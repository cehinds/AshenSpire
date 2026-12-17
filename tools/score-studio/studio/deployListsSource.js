// The Deploy & Lists pane's one window onto the Studio's lists: decks (Studio state customDecks,
// cards only) and loadouts (loadoutStore.js), read and edited through the same names for both.
import manifestConfig from './deployManifest.json' with { type: 'json' };
import sourceConfig from './deployListsSource.json' with { type: 'json' };
import { state } from './studioState.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { SaveStudioFiles } from './menuBuilder.js';
import { DuplicateDeck } from '../deckActions.js';
import {
    CopiesOf,
    PruneAllCopies,
} from '../deckCopies.js';
import { downloadJsonFile } from '../studioToolsModal.js';
import { ListBundle } from './tileJsonActions.js';
import {
    CreateLoadout,
    GetLoadout,
    ListLoadouts,
    OnLoadoutsChanged,
    RemoveItemsFromLoadout,
    UpsertLoadout,
} from '../loadoutStore.js';

const { kinds: Kinds } = manifestConfig;
const DeckKind = Kinds.deck.id;
const LoadoutKind = Kinds.loadout.id;

// The game builds one card per entry, so a deck deploys each card as many times as its copies.
function deckDeployEntries(deck)
{
    const cardIds = deck.cardIds || [];
    return cardIds.flatMap(cardId => Array(CopiesOf(deck, cardId)).fill(cardId));
}

function deckList(deck)
{
    return {
        id: deck.id,
        kind: DeckKind,
        name: deck.name,
        assignedClassId: deck.assignedClassId || null,
        entries: [...(deck.cardIds || [])],
        deployEntries: deckDeployEntries(deck),
        deployMode: manifestConfig.defaultDeployMode,
    };
}

function loadoutList(loadout)
{
    return {
        id: loadout.id,
        kind: LoadoutKind,
        name: loadout.name,
        assignedClassId: loadout.assignedClassId || null,
        entries: [...(loadout.itemKeys || [])],
        deployEntries: [...(loadout.itemKeys || [])],
        deployMode: loadout.deployMode || manifestConfig.defaultDeployMode,
    };
}

/** Every list of the kind, in the Studio's order. */
export function ListDeployLists(kind)
{
    return kind === DeckKind
        ? (state.customDecks || []).map(deckList)
        : ListLoadouts().map(loadoutList);
}

/** One list of the kind, or null. */
export function FindDeployList(kind, id)
{
    return ListDeployLists(kind).find(list => list.id === id) || null;
}

/** The name of a card or item entry, falling back to its id. */
export function EntryName(kind, entry)
{
    const found = kind === DeckKind
        ? (state.cards || []).find(card => card.id === entry)
        : (state.items || []).find(item => item.key === entry);
    return found?.name || entry;
}

/** The name of a class, falling back to its id. */
export function ClassName(classId)
{
    const found = (state.customClasses || []).find(row => row.id === classId);
    return found?.name || classId;
}

function commitDecks(next)
{
    PushHistory();
    state.customDecks = next;
    SaveDraft({ autoName: false });
    SyncAllViews();
}

// Copy counts follow cardIds, so a card removed and added back deploys once, not its old count.
function editedDecks(decks, id, edit)
{
    return PruneAllCopies(decks.map(deck => (
        deck.id === id
            ? edit(deck)
            : deck
    )));
}

function editDeck(id, edit)
{
    commitDecks(editedDecks(state.customDecks || [], id, edit));
}

/** The deck list with one card taken out of a deck, its copy count with it. */
export function DecksWithoutCard(decks, id, cardId)
{
    return editedDecks(decks, id, deck => ({
        ...deck,
        cardIds: deck.cardIds.filter(entry => entry !== cardId),
    }));
}

export function RenameDeployList(kind, id, name)
{
    if (kind === DeckKind)
    {
        editDeck(id, deck => ({
            ...deck,
            name,
        }));
        return;
    }
    const loadout = GetLoadout(id);
    if (loadout)
    {
        UpsertLoadout({
            ...loadout,
            name,
        });
    }
}

export function RemoveDeployEntry(kind, id, entry)
{
    if (kind === DeckKind)
    {
        commitDecks(DecksWithoutCard(state.customDecks || [], id, entry));
        return;
    }
    RemoveItemsFromLoadout(id, [entry]);
}

/** Sets a loadout's own deploy mode; a deck has none of its own, so this only keeps loadouts. */
export function SetListDeployMode(kind, id, deployMode)
{
    const loadout = kind === LoadoutKind
        ? GetLoadout(id)
        : null;
    if (loadout)
    {
        UpsertLoadout({
            ...loadout,
            deployMode,
        });
    }
}

/** Saves a copy of the list under `name`; resolves the new list, or null. */
export function CloneDeployList(kind, id, name)
{
    if (kind === LoadoutKind)
    {
        const source = GetLoadout(id);
        if (!source)
        {
            return null;
        }
        const created = CreateLoadout({
            name,
            assignedClassId: source.assignedClassId,
            itemKeys: source.itemKeys,
            boxArt: source.boxArt ?? null,
        });
        return loadoutList(created);
    }
    const copied = DuplicateDeck(state, id, name);
    if (!copied)
    {
        return null;
    }
    commitDecks(copied.customDecks);
    return deckList(copied.deck);
}

/** Downloads one list as a Studio bundle, so File > Import can read it back with its copies. */
export function ExportDeployList(list)
{
    downloadJsonFile(
        `${list.id}${sourceConfig.exportSuffix}`,
        ListBundle(list.kind, list.id),
    );
}

/** Saves the Studio's files (decks and loadouts go to their own repo files). */
export function SaveDeployLists()
{
    return SaveStudioFiles();
}

/** The repo path a kind's lists are promoted into, from the deploy route table. */
export function TargetPath(kind, routeTable)
{
    return routeTable?.[sourceConfig.pathKeys[kind]] || '';
}

/** Calls `listener` after the loadouts change; returns the function that stops it. */
export function OnLoadoutListsChanged(listener)
{
    return OnLoadoutsChanged(listener);
}
