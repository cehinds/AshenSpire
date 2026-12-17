// Tile actions on lists: add to a deck or loadout, drops, merges and reorder.
import handlerConfig from './tileActionHandlers.json' with { type: 'json' };
import { state } from './studioState.js';
import { PushHistory } from './history.js';
import { Toast } from './toast.js';
import { AskDeck } from './paneNameDialog.js';
import { addSelectedCardsToDeck } from '../cardSelection.js';
import { MergeDeckInto } from '../deckActions.js';
import { deckCatalogOptions } from '../deckCatalog.js';
import {
    AddItemsToLoadout,
    GetLoadout,
    ListLoadouts,
    ReorderLoadouts,
    RunWithoutUndoPoint,
    UpsertLoadout,
} from '../loadoutStore.js';
import dragConfig from './tileDragDrop.json' with { type: 'json' };
import {
    MergeVisibleOrder,
    MoveInOrder,
    ToolbarViewFor,
} from './galleryToolbarModel.js';
import { editTile } from './tileRecordActions.js';
import {
    afterStateChange,
    nameOf,
    partWords,
    say,
    undoToast,
} from './tileActionShared.js';

const {
    kinds,
    orderKeys,
    galleryKeys,
    text,
} = handlerConfig;

function pickerRows(kind)
{
    if (kind === kinds.deck)
    {
        return deckCatalogOptions(state)
            .filter(option => option.kind === handlerConfig.customDeckKind)
            .map(option => ({
                id: option.id,
                label: option.name,
                cardCount: option.cardCount,
            }));
    }
    return ListLoadouts().map(row => ({
        id: row.id,
        label: row.name,
        cardCount: row.itemKeys.length,
    }));
}

async function chooseLists(targetKind)
{
    const rows = pickerRows(targetKind);
    const words = partWords(
        [
            text.picker,
            targetKind,
        ],
        handlerConfig.pickerParts,
    );
    const chosen = await AskDeck(
        document,
        words,
        rows,
        handlerConfig.pickerKeyOverrides[targetKind],
    );
    return {
        ids: chosen?.deckIds || [],
        open: Boolean(chosen?.openDeck),
    };
}

// Add and open: the first list that got the items opens, as its own tile's Edit does.
function openFirst(targetKind, choice)
{
    if (choice.open)
    {
        editTile({ kind: targetKind, id: choice.ids[0] });
    }
}

function addCardsToDecks(deckIds, cardIds)
{
    PushHistory();
    for (const deckId of deckIds)
    {
        state.customDecks = addSelectedCardsToDeck(state.customDecks, deckId, cardIds);
    }
    afterStateChange();
    undoToast(say(
        text.added,
        {
            count: cardIds.length,
            name: deckIds.map(deckId => nameOf(kinds.deck, deckId)).join(handlerConfig.nameJoiner),
        },
    ));
}

function addItemsToLoadouts(loadoutIds, itemKeys)
{
    PushHistory();
    RunWithoutUndoPoint(() =>
    {
        for (const loadoutId of loadoutIds)
        {
            AddItemsToLoadout(loadoutId, itemKeys);
        }
    });
    undoToast(say(
        text.added,
        {
            count: itemKeys.length,
            name: loadoutIds
                .map(loadoutId => nameOf(kinds.loadout, loadoutId))
                .join(handlerConfig.nameJoiner),
        },
    ));
}

export async function addToDeckAction({ ids })
{
    const choice = await chooseLists(kinds.deck);
    if (choice.ids.length)
    {
        addCardsToDecks(choice.ids, ids);
        openFirst(kinds.deck, choice);
    }
}

export async function addToLoadoutAction({ ids })
{
    const choice = await chooseLists(kinds.loadout);
    if (choice.ids.length)
    {
        addItemsToLoadouts(choice.ids, ids);
        openFirst(kinds.loadout, choice);
    }
}

// A drag sets the order by hand, so the view switches to the custom sort that shows it.
function applyOrder(kind, order)
{
    storeOrder(kind, order);
    ToolbarViewFor(galleryKeys[kind]).sort = handlerConfig.customSort;
}

function storeOrder(kind, order)
{
    const orderKey = orderKeys[kind];
    if (kind === kinds.deck)
    {
        let decks = state.customDecks;
        const rank = new Map(order.map((id, at) => [id, at]));
        decks = [...decks].sort((first, second) =>
            (rank.get(first.id) ?? rank.size) - (rank.get(second.id) ?? rank.size)
        );
        state.customDecks = decks;
        return;
    }
    if (kind === kinds.loadout)
    {
        ReorderLoadouts(order);
        return;
    }
    state.galleryOrder = {
        ...state.galleryOrder,
        [orderKey]: order,
    };
}

// Every id of the kind in its current order: the saved custom order first, then the rest.
function fullOrderOf(kind)
{
    if (kind === kinds.deck)
    {
        return state.customDecks.map(deck => deck.id);
    }
    if (kind === kinds.loadout)
    {
        return ListLoadouts().map(row => row.id);
    }
    const everyId = kind === kinds.card
        ? state.cards.map(card => card.id)
        : state.items.map(item => item.key);
    const saved = (state.galleryOrder?.[orderKeys[kind]] ?? []).filter(id => everyId.includes(id));
    return [
        ...saved,
        ...everyId.filter(id => !saved.includes(id)),
    ];
}

export function reorderAction({ kind, ids, beforeId, displayedIds })
{
    const order = MergeVisibleOrder(
        fullOrderOf(kind),
        MoveInOrder(displayedIds, ids, beforeId),
    );
    if (kind !== kinds.loadout)
    {
        PushHistory();
    }
    applyOrder(kind, order);
    afterStateChange();
    Toast(say(text.reordered, { name: nameOf(kind, ids[0]) }));
}

export function addToListAction({ kind, ids, targetId })
{
    if (kind === kinds.card)
    {
        try
        {
            addCardsToDecks([targetId], ids);
        }
        catch (error)
        {
            Toast(error.message);
        }
        return;
    }
    addItemsToLoadouts([targetId], ids);
}

function mergeDecks({ sourceId, targetId, mode })
{
    PushHistory();
    if (mode === dragConfig.modes.add)
    {
        state.customDecks = MergeDeckInto(state.customDecks, sourceId, targetId);
    }
    else
    {
        const source = state.customDecks.find(deck => deck.id === sourceId);
        state.customDecks = state.customDecks.map(deck => deck.id === targetId
            ? {
                ...deck,
                cardIds: [...source.cardIds],
                copies: structuredClone(source.copies),
            }
            : deck
        );
    }
    afterStateChange();
}

function mergeLoadouts({ sourceId, targetId, mode })
{
    const source = GetLoadout(sourceId);
    const target = GetLoadout(targetId);
    if (mode === dragConfig.modes.add)
    {
        AddItemsToLoadout(targetId, source.itemKeys);
        return;
    }
    UpsertLoadout({
        ...target,
        itemKeys: [...source.itemKeys],
    });
}

export function mergeListsAction(payload)
{
    if (payload.kind === kinds.deck)
    {
        mergeDecks(payload);
    }
    else
    {
        mergeLoadouts(payload);
    }
    const key = payload.mode === dragConfig.modes.add
        ? text.merged
        : text.replaced;
    undoToast(say(
        key,
        {
            source: nameOf(payload.kind, payload.sourceId),
            target: nameOf(payload.kind, payload.targetId),
        },
    ));
}
