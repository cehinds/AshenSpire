import { DeckRuleBreaks } from '../../../deckRules.js';
import { RuleBreakText } from '../../../deckRulesUi.js';
import { state, StudioUi } from '../../studioState.js';
import { HistoryRevision, PushHistoryWith, SnapshotState, UndoLast } from '../../history.js';
import history from '../../history.json' with { type: 'json' };
import { SaveDraft } from '../../draft.js';
import { SyncAllViews } from '../../views.js';
import { CanRepair, GuardedChange, ReviewedDecks, SameVersion } from './repairPlan.js';
import config from './diagnostics.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };

const { words } = config;

/**
 * Fingerprint the undoable working state as well as the selected project.
 * @returns {object|null} Version or null if no project is open.
 */
export function CurrentVersion()
{
    const session = StudioUi.projectSession;
    if (!session)
    {
        return null;
    }
    return {
        session,
        id: session.Id,
        savedAt: session.SavedAt,
        revision: HistoryRevision(),
        content: SnapshotState(),
    };
}

function breaches(deck)
{
    return DeckRuleBreaks(deck, state.cards).map(row => RuleBreakText(row, id => id));
}

function validate(
    view,
    plan,
    next,
)
{
    const warnings = [];
    for (const { index, name } of plan.changes)
    {
        const previous = new Set(breaches(view.snapshot.customDecks[index]));
        for (const message of breaches(next[index]))
        {
            if (!previous.has(message))
            {
                warnings.push([name, message].join(author.separator));
            }
        }
    }
    return warnings;
}

/**
 * Commit only the reviewed deck changes through the global history stack.
 * @param {object} view Detached report already checked for concurrent changes.
 * @param {object} plan Confirmed replacement plan.
 */
export function CommitDecks(view, plan)
{
    const decks = ReviewedDecks(view, plan);
    const problems = validate(
        view,
        plan,
        decks,
    );
    if (problems.length)
    {
        throw new Error(problems.join(author.line));
    }
    PushHistoryWith({ [history.labelKey]: words.apply });
    state.customDecks = decks;
}

function apply(view, plan)
{
    CommitDecks(view, plan);
    SaveDraft({ autoName: false });
    SyncAllViews();
    StudioUi.deckListPanelUi?.refresh();
    return {
        version: CurrentVersion(),
        point: state.undoStack.at(-1),
    };
}

function canUndo(previous, version)
{
    return previous?.point && state.undoStack.at(-1) === previous.point
        && SameVersion(previous.version, version);
}

function undo(previous)
{
    if (!canUndo(previous, CurrentVersion()))
    {
        throw new Error(words.stale);
    }
    UndoLast();
    StudioUi.deckListPanelUi?.refresh();
    return null;
}

function changeRunner(context)
{
    const { changed, failed } = context;
    let busy = false;
    async function edit(change, message)
    {
        if (busy)
        {
            return;
        }
        busy = true;
        try
        {
            const receipt = await GuardedChange(context, change);
            await changed(receipt, message);
        }
        catch (error)
        {
            failed(error);
        }
        finally
        {
            busy = false;
        }
    }
    return edit;
}

/**
 * Bind repair, validation and undo to the specific report currently being displayed.
 * @param {object} context Editor version guard, checked report and feedback functions.
 * @returns {object} Actions for this checked version only.
 */
export function RepairActions(context)
{
    const {
        source,
        view,
        previous,
    } = context;
    const edit = changeRunner(context);
    const reverse = () => edit(() => undo(previous), words.undone);
    return {
        validate: plan =>
            CanRepair(source, view)
                ? validate(
                    view,
                    plan,
                    ReviewedDecks(view, plan),
                )
                : [words.unsafe],
        apply: plan => edit(() => apply(view, plan), words.applied),
        undo: canUndo(previous, source.version)
            ? reverse
            : null,
    };
}
