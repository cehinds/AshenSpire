// Recovery runs on a detached snapshot. No path here can write a project or replace a draft.
import {
    BuildProjectRecord,
    HasValidScoring,
    ProjectIdFromName,
} from '../../../projects/projectFormat.js';
import { CopiesOf } from '../../../deckCopies.js';
import { ProjectBackendKind } from '../../../projects/projectBackends.js';
import { ProfileIssues, ReadProfile } from '../systems/preferences.js';
import diagnostics from './diagnostics.json' with { type: 'json' };
import config from './projectHealth.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };

const { words } = config;

const { kinds } = diagnostics;

function mark(
    view,
    kind,
    message = words[kind],
    affected,
)
{
    view.issues.push(message);
    view.findings.push({
        kind,
        message,
        affected,
    });
}

function checkCards(view, cards)
{
    const duplicate = new Set();
    for (const card of cards)
    {
        if (!card?.id)
        {
            mark(view, kinds.invalid);
        }
        else if (view.cards.has(card.id))
        {
            duplicate.add(card.id);
            mark(
                view,
                kinds.duplicate,
                [words.duplicate, card.id].join(author.separator),
                card.id,
            );
        }
        else
        {
            view.cards.set(card.id, card.name);
        }
    }
    for (const id of duplicate)
    {
        view.cards.delete(id);
    }
    checkDecks(view, duplicate);
}

function checkDecks(view, duplicate)
{
    const decks = view.snapshot.customDecks ?? [];
    if (!Array.isArray(decks))
    {
        mark(view, kinds.badDeck);
        return;
    }
    for (const [index, deck] of decks.entries())
    {
        const name = deck?.name || deck?.id || index + 1;
        if (!Array.isArray(deck?.cardIds))
        {
            mark(
                view,
                kinds.badDeck,
                [name, words.badDeck].join(author.separator),
                name,
            );
            continue;
        }
        view.entries += deck.cardIds.length;
        for (const id of new Set(deck.cardIds))
        {
            if (!view.cards.has(id) && !duplicate.has(id))
            {
                const message = [
                    name,
                    words.missingCard,
                    id,
                ].join(author.separator);
                view.broken.push({
                    index,
                    id,
                    message,
                });
            }
        }
    }
}

function checkDraft(view, source)
{
    if (source.failed || !source.autosave)
    {
        mark(
            view,
            source.failed
                ? kinds.failed
                : kinds.off,
        );
    }
    try
    {
        const raw = source.readDraft();
        view.rawDraft = raw;
        if (raw === null)
        {
            return;
        }
        try
        {
            view.draft = JSON.parse(raw);
            if (HasValidScoring(view.draft))
            {
                return;
            }
        }
        catch
        {
            view.draft = raw;
        }
        mark(view, kinds.badDraft);
        view.draftInvalid = true;
    }
    catch
    {
        mark(view, kinds.draftUnavailable);
        view.draftUnavailable = true;
    }
}

async function checkSaved(view, source)
{
    if (source.store.kind === ProjectBackendKind.Memory)
    {
        mark(view, kinds.memory);
    }
    try
    {
        view.saved = structuredClone(await source.store.Read(source.id));
        if (!view.saved)
        {
            mark(view, kinds.gone);
        }
        else if (view.saved.savedAt !== source.savedAt)
        {
            mark(view, kinds.stale);
        }
    }
    catch (error)
    {
        mark(
            view,
            kinds.unreadable,
            [words.unreadable, error.message].join(author.space),
        );
    }
}

async function checkSystems(view, source)
{
    try
    {
        view.profile = ReadProfile(await source.readSystems());
        const issues = ProfileIssues(view.profile);
        view.systemsOk = !issues.length;
        issues.forEach(issue =>
            mark(
                view,
                kinds.provider,
                issue,
            )
        );
    }
    catch (error)
    {
        mark(
            view,
            kinds.providerFailed,
            [words.providerFailed, error.message].join(author.space),
        );
    }
}

/**
 * Compare detached working data with storage, current providers and card references.
 * @param {object} source Editor session and read-only data access.
 * @returns {Promise<object>} Project findings and backup data.
 */
export async function CheckProject(source)
{
    const view = {
        snapshot: structuredClone(source.snapshot),
        cards: new Map(),
        entries: 0,
        issues: [],
        findings: [],
        broken: [],
        problems: [],
    };
    try
    {
        view.problems = source.readProblems?.() ?? [];
    }
    catch
    {
        mark(view, kinds.problemCheck);
    }
    if (!HasValidScoring(view.snapshot))
    {
        mark(view, kinds.scoring);
    }
    checkCards(view, source.cards);
    checkDraft(view, source);
    await Promise.all([checkSaved(view, source), checkSystems(view, source)]);
    return view;
}

// Studio keeps a card ID once. Fold repeated IDs into the first slot's copy count.
function relink(deck, links)
{
    const counts = new Map();
    for (const id of deck.cardIds)
    {
        const target = links.get(id) ?? id;
        counts.set(target, (counts.get(target) ?? 0) + CopiesOf(deck, id));
    }
    deck.cardIds = [...counts.keys()];
    const extra = [...counts].filter(([, count]) => count > 1);
    if (extra.length)
    {
        deck.copies = Object.fromEntries(extra);
    }
    else
    {
        delete deck.copies;
    }
}

/**
 * Make an independent repair copy.
 * @param {object} view Checked data.
 * @param {string[]} choices Replacement IDs, one per broken link.
 * @returns {object} Repaired snapshot with merged copies.
 */
export function RepairSnapshot(view, choices)
{
    const copy = structuredClone(view.snapshot);
    const replacements = new Map();
    for (const [position, { index, id }] of view.broken.entries())
    {
        const next = choices[position];
        if (!view.cards.has(next))
        {
            throw new Error(words.incomplete);
        }
        if (!replacements.has(index))
        {
            replacements.set(index, new Map());
        }
        replacements.get(index).set(id, next);
    }
    for (const [index, links] of replacements)
    {
        relink(copy.customDecks[index], links);
    }
    return copy;
}

/**
 * Build a separately named project recovery file.
 * @param {string} name Original project title.
 * @param {object} snapshot Recovery data.
 * @param {object} workingContext Optional editor selection.
 * @returns {object} Exportable project record.
 */
export function RecoveryRecord(
    name,
    snapshot,
    workingContext,
)
{
    const title = [words.copy, name].join(author.space);
    return BuildProjectRecord({
        id: ProjectIdFromName(title),
        name: title,
        snapshot,
        workingContext,
        savedAt: snapshot.savedAt ?? null,
    });
}
