import { CopiesOf, DeckSize } from '../../../deckCopies.js';
import { RepairSnapshot } from './healthReport.js';
import diagnostics from './diagnostics.json' with { type: 'json' };

const { words } = diagnostics;

function supported(deck)
{
    const ids = deck.cardIds;
    if (!ids.every(id => typeof id === typeof '' && id))
    {
        return false;
    }
    const counts = deck.copies;
    if (counts !== undefined && (!counts || typeof counts !== typeof {} || Array.isArray(counts)))
    {
        return false;
    }
    return Object.entries(counts ?? {}).every(([id, count]) =>
        ids.includes(id) && Number.isSafeInteger(count) && count >= 1
    );
}

function list(deck)
{
    return deck.cardIds.map(id => id + words.times + CopiesOf(deck, id));
}

function changeFor(
    view,
    after,
    index,
)
{
    const before = view.snapshot.customDecks[index];
    const count = DeckSize(before);
    if (!supported(before) || !Number.isSafeInteger(count) || count !== DeckSize(after))
    {
        throw new Error(words.unsafe);
    }
    return {
        index,
        name: before.name || before.id || index + 1,
        before: list(before),
        after: list(after),
        count,
    };
}

/**
 * Prepare a detached repair for review. Repeated IDs and merged counts must preserve deck size.
 * @param {object} view Health report.
 * @param {string[]} choices Valid replacement IDs, one per missing link.
 * @returns {object} Before and after rows plus the exact choices shown to the author.
 */
export function RepairPlan(view, choices)
{
    const snapshot = RepairSnapshot(view, choices);
    const affected = new Set(view.broken.map(link => link.index));
    const changes = [...affected].map(index =>
        changeFor(
            view,
            snapshot.customDecks[index],
            index,
        )
    );
    return { changes, choices: [...choices] };
}

/**
 * Compare the open project, its stored version and the complete undoable working state.
 * @param {object} expected Version captured as a check started.
 * @param {object} current Fresh editor version.
 * @returns {boolean} True if the editor still represents the inspected work.
 */
export function SameVersion(expected, current)
{
    return Boolean(current) && expected.session === current.session
        && expected.id === current.id && expected.savedAt === current.savedAt
        && expected.revision === current.revision && expected.content === current.content;
}

/**
 * Refuse unsafe live changes while keeping isolated recovery downloads available.
 * @param {object} source Original project state.
 * @param {object} view Detached report.
 * @returns {boolean} Whether Studio can safely change this draft.
 */
export function CanRepair(source, view)
{
    if (
        view.draftInvalid || view.draftUnavailable || source.failed
        || !view.saved || view.saved.savedAt !== source.savedAt
    )
    {
        return false;
    }
    if (!view.draft || !source.autosave)
    {
        return true;
    }
    // A draft shared by this browser may belong to a different project.
    const comparable = snapshot => JSON.stringify({ ...snapshot, savedAt: null });
    return comparable(view.snapshot) === comparable(view.draft);
}

/**
 * Check the saved record and local draft immediately before committing to Studio history.
 * @param {object} context Inspected source, health report and latest-version reader.
 * @param {Function} apply Synchronous mutation, called only after all checks pass.
 * @returns {*} The mutation result.
 */
export async function GuardedChange({
    source,
    view,
    version,
}, apply)
{
    if (!CanRepair(source, view))
    {
        throw new Error(words.unsafe);
    }
    const stored = await source.store.Read(source.id);
    if (
        !SameVersion(source.version, version())
        || JSON.stringify(stored) !== JSON.stringify(view.saved)
        || source.readDraft() !== view.rawDraft
    )
    {
        throw new Error(words.stale);
    }
    return apply();
}

/**
 * Recreate the exact reviewed edit without exposing the captured snapshot to the caller.
 * @param {object} view Inspected source.
 * @param {object} plan Preview confirmed by the author.
 * @returns {object[]} The repaired custom decks only.
 */
export function ReviewedDecks(view, plan)
{
    const fresh = RepairPlan(view, plan.choices);
    if (!fresh.changes.length || JSON.stringify(fresh.changes) !== JSON.stringify(plan.changes))
    {
        throw new Error(words.stale);
    }
    return RepairSnapshot(view, plan.choices).customDecks;
}
