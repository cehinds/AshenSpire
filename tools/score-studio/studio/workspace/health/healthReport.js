// Recovery runs on a detached snapshot. No path here can write a project or replace a draft.
import {
    BuildProjectRecord,
    HasValidScoring,
    ProjectIdFromName,
} from '../../../projects/projectFormat.js';
import { CopiesOf } from '../../../deckCopies.js';
import { ProjectBackendKind } from '../../../projects/projectBackends.js';
import { ProfileIssues, ReadProfile } from '../systems/preferences.js';
import config from './projectHealth.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };

const { words } = config;

function checkCards(view, cards)
{
    const duplicate = new Set();
    for (const card of cards)
    {
        if (!card?.id)
        {
            view.issues.push(words.invalid);
        }
        else if (view.cards.has(card.id))
        {
            duplicate.add(card.id);
            view.issues.push([words.duplicate, card.id].join(author.separator));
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
    const decks = view.snapshot.customDecks ?? [];
    if (!Array.isArray(decks))
    {
        view.issues.push(words.badDeck);
        return;
    }
    for (const [index, deck] of decks.entries())
    {
        const name = deck?.name || deck?.id || index + 1;
        if (!Array.isArray(deck?.cardIds))
        {
            view.issues.push([name, words.badDeck].join(author.separator));
            continue;
        }
        view.entries += deck.cardIds.length;
        for (const id of new Set(deck.cardIds))
        {
            if (!view.cards.has(id) && !duplicate.has(id))
            {
                const message = [name, words.missingCard, id].join(author.separator);
                view.broken.push({ index, id, message });
            }
        }
    }
}

function checkDraft(view, source)
{
    if (source.failed || !source.autosave)
    {
        view.issues.push(source.failed ? words.failed : words.off);
    }
    try
    {
        const raw = source.readDraft();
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
        view.issues.push(words.badDraft);
        view.draftInvalid = true;
    }
    catch
    {
        view.issues.push(words.draftUnavailable);
        view.draftUnavailable = true;
    }
}

async function checkSaved(view, source)
{
    if (source.store.kind === ProjectBackendKind.Memory)
    {
        view.issues.push(words.memory);
    }
    try
    {
        view.saved = await source.store.Read(source.id);
        if (!view.saved)
        {
            view.issues.push(words.gone);
        }
        else if (view.saved.savedAt !== source.savedAt)
        {
            view.issues.push(words.stale);
        }
    }
    catch (error)
    {
        view.issues.push([words.unreadable, error.message].join(author.space));
    }
}

async function checkSystems(view, source)
{
    try
    {
        view.profile = ReadProfile(await source.readSystems());
        const issues = ProfileIssues(view.profile);
        view.systemsOk = !issues.length;
        view.issues.push(...issues);
    }
    catch (error)
    {
        view.issues.push([words.providerFailed, error.message].join(author.space));
    }
}

export async function CheckProject(source)
{
    const view = {
        snapshot: structuredClone(source.snapshot),
        cards: new Map(),
        entries: 0,
        issues: [],
        broken: [],
        problems: [],
    };
    try
    {
        view.problems = source.readProblems?.() ?? [];
    }
    catch
    {
        view.issues.push(words.problemCheck);
    }
    if (!HasValidScoring(view.snapshot))
    {
        view.issues.push(words.scoring);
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

export function RecoveryRecord(name, snapshot, workingContext)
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
