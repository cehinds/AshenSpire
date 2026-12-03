// What each tile menu action and each tile drop does to the Studio. Registered once at boot with
// the tile kit; the kit itself knows nothing about decks, loadouts, cards or equipment.
import handlerConfig from './tileActionHandlers.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { StudioText } from '../studioText.js';
import {
    AttachTileContextMenu,
    RunTileAction,
    SetTileActionHandler,
} from './kit/tileActions.js';
import { PushHistory, UndoLast } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { Toast } from './toast.js';
import { SelectStudioCard, SelectStudioItem } from './cardGallery.js';
import { RunPaneAction } from './paneActionHandlers.js';
import { AskDeck } from './paneNameDialog.js';
import { ConfirmDeckChange } from '../deckConfirm.js';
import { addSelectedCardsToDeck } from '../cardSelection.js';
import { buildStudioBundle } from '../customDecks.js';
import {
    DuplicateDeck,
    MergeDeckInto,
} from '../deckActions.js';
import { deckCatalogOptions } from '../deckCatalog.js';
import { downloadJsonFile } from '../studioToolsModal.js';
import {
    AddItemsToLoadout,
    CreateLoadout,
    GetLoadout,
    ListLoadouts,
    RemoveLoadout,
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

const {
    actions,
    paneActions,
    kinds,
    orderKeys,
    galleryKeys,
    file,
    text,
} = handlerConfig;

function say(key, tokens)
{
    return StudioText(key, tokens);
}

function undoToast(message)
{
    Toast(
        message,
        {
            actionLabel: say(text.undo),
            onAction: UndoLast,
        },
    );
}

function nameOf(kind, id)
{
    const found = {
        [kinds.card]: () => state.cards.find(card => card.id === id),
        [kinds.item]: () => state.items.find(item => item.key === id),
        [kinds.deck]: () => (state.customDecks || []).find(deck => deck.id === id),
        [kinds.loadout]: () => GetLoadout(id),
    }[kind]();
    return found?.name || id;
}

function partWords(path, parts, tokens = {})
{
    return Object.fromEntries(parts.map(part => [
        part,
        StudioText([...path, part].join(handlerConfig.pathJoiner), tokens),
    ]));
}

function jsonFileName(id)
{
    return `${id}${file.extension}`;
}

function recordOf(kind, id)
{
    return {
        [kinds.card]: () => state.cards.find(card => card.id === id),
        [kinds.item]: () => state.items.find(item => item.key === id),
        [kinds.deck]: () => (state.customDecks || []).find(deck => deck.id === id),
        [kinds.loadout]: () => GetLoadout(id),
    }[kind]();
}

function afterStateChange()
{
    SaveDraft({ autoName: false });
    SyncAllViews();
}

// ---- edit ----

function editTile({ kind, id })
{
    if (kind === kinds.card)
    {
        SelectStudioCard(id);
        StudioUi.cardEditorDockUi?.edit(id);
    }
    else if (kind === kinds.item)
    {
        SelectStudioItem(id);
        StudioUi.cardEditorDockUi?.editItem(id);
    }
    else if (kind === kinds.deck)
    {
        StudioUi.deckWorkspaceUi?.open(id);
    }
    else
    {
        RunTileAction(actions.editLoadout, { id });
    }
}

// ---- duplicate ----

function freshItemId(baseId)
{
    const taken = new Set(state.items.map(item => item.id));
    let candidate = `${baseId}${handlerConfig.idJoiner}${handlerConfig.copySuffix}`;
    let number = handlerConfig.firstCopyNumber;
    while (taken.has(candidate))
    {
        candidate = `${baseId}${handlerConfig.idJoiner}${handlerConfig.copySuffix}${number}`;
        number += 1;
    }
    return candidate;
}

function duplicateItem(id)
{
    const source = state.items.find(item => item.key === id);
    if (!source)
    {
        return;
    }
    const copyId = freshItemId(source.id);
    const copy = {
        ...structuredClone(source),
        id: copyId,
        key: `${source.kind}${handlerConfig.itemKeyJoiner}${copyId}`,
        name: say(text.copyName, { name: source.name }),
        _custom: true,
    };
    PushHistory();
    state.items.unshift(copy);
    afterStateChange();
    Toast(say(text.duplicated, { name: source.name }));
}

function duplicateDeck(id)
{
    const name = say(text.copyName, { name: nameOf(kinds.deck, id) });
    const result = DuplicateDeck(state, id, name);
    if (!result)
    {
        return;
    }
    PushHistory();
    state.customDecks = result.customDecks;
    afterStateChange();
    Toast(say(text.duplicated, { name }));
}

function duplicateLoadout(id)
{
    const source = GetLoadout(id);
    if (!source)
    {
        return;
    }
    const name = say(text.copyName, { name: source.name });
    CreateLoadout({
        name,
        assignedClassId: source.assignedClassId,
        itemKeys: source.itemKeys,
    });
    Toast(say(text.duplicated, { name }));
}

function duplicateTile({ kind, id })
{
    if (kind === kinds.card)
    {
        SelectStudioCard(id);
        RunPaneAction(paneActions.duplicate, {});
    }
    else if (kind === kinds.item)
    {
        duplicateItem(id);
    }
    else if (kind === kinds.deck)
    {
        duplicateDeck(id);
    }
    else
    {
        duplicateLoadout(id);
    }
}

// ---- add to a list ----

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
    );
    return chosen?.deckIds || [];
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
            name: loadoutIds.map(loadoutId => nameOf(kinds.loadout, loadoutId)).join(handlerConfig.nameJoiner),
        },
    ));
}

async function addToDeckAction({ ids })
{
    const deckIds = await chooseLists(kinds.deck);
    if (deckIds.length)
    {
        addCardsToDecks(deckIds, ids);
    }
}

async function addToLoadoutAction({ ids })
{
    const loadoutIds = await chooseLists(kinds.loadout);
    if (loadoutIds.length)
    {
        addItemsToLoadouts(loadoutIds, ids);
    }
}

// ---- JSON ----

function bundleOf(kind, id)
{
    const record = recordOf(kind, id);
    if (kind === kinds.deck)
    {
        const members = new Set(record.cardIds);
        return buildStudioBundle({
            name: record.name,
            cards: state.cards.filter(card => members.has(card.id)),
            customDecks: [record],
        });
    }
    return {
        schema: handlerConfig.file.loadoutSchema,
        name: record.name,
        loadouts: [record],
    };
}

function copyJsonAction({ kind, id })
{
    if (kind === kinds.card)
    {
        SelectStudioCard(id);
        RunPaneAction(paneActions.copyJson, {});
        return;
    }
    const data = kind === kinds.item
        ? recordOf(kind, id)
        : bundleOf(kind, id);
    const json = JSON.stringify(
        data,
        null,
        file.indent,
    );
    navigator.clipboard?.writeText(json).then(
        () => Toast(say(text.jsonCopied, { name: nameOf(kind, id) })),
    );
}

function exportJsonAction({ kind, id })
{
    if (kind === kinds.card)
    {
        SelectStudioCard(id);
        RunPaneAction(paneActions.exportJson, {});
        return;
    }
    const data = kind === kinds.item
        ? {
            name: nameOf(kind, id),
            items: [recordOf(kind, id)],
        }
        : bundleOf(kind, id);
    downloadJsonFile(jsonFileName(id), data);
}

// ---- delete ----

async function confirmDelete(name)
{
    const asked = partWords(
        [text.confirmDelete],
        handlerConfig.confirmParts,
        { name },
    );
    return ConfirmDeckChange(document, asked);
}

function removeItemWithHistory(id)
{
    const entry = state.items.find(item => item.key === id);
    if (!entry?._custom)
    {
        Toast(say(text.cannotDelete, { name: nameOf(kinds.item, id) }));
        return false;
    }
    PushHistory();
    state.items = state.items.filter(item => item.key !== id);
    return true;
}

function removeRecord(kind, id)
{
    if (kind === kinds.loadout)
    {
        return RemoveLoadout(id);
    }
    if (kind === kinds.item)
    {
        return removeItemWithHistory(id) && finishRemoval();
    }
    PushHistory();
    if (kind === kinds.deck)
    {
        state.customDecks = state.customDecks.filter(deck => deck.id !== id);
    }
    afterStateChange();
    return true;
}

async function deleteTile({ kind, id })
{
    if (kind === kinds.card)
    {
        SelectStudioCard(id);
        RunPaneAction(paneActions.delete, {});
        return;
    }
    const name = nameOf(kind, id);
    if (await confirmDelete(name) && removeRecord(kind, id))
    {
        undoToast(say(text.deleted, { name }));
    }
}

// ---- reorder ----

function applyOrder(kind, order)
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
    ToolbarViewFor(galleryKeys[kind]).sort = handlerConfig.customSort;
}

function finishRemoval()
{
    afterStateChange();
    return true;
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

function reorderAction({ kind, ids, beforeId, displayedIds })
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

// ---- drops on lists ----

function addToListAction({ kind, ids, targetId })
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

function mergeListsAction(payload)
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

/** Registers every tile action and lets a right-click on a tile open the tile menu. */
export function Wire()
{
    const handlers = {
        [actions.edit]: editTile,
        [actions.duplicate]: duplicateTile,
        [actions.addToDeck]: addToDeckAction,
        [actions.addToLoadout]: addToLoadoutAction,
        [actions.copyJson]: copyJsonAction,
        [actions.exportJson]: exportJsonAction,
        [actions.delete]: deleteTile,
        [actions.reorder]: reorderAction,
        [actions.addToList]: addToListAction,
        [actions.mergeLists]: mergeListsAction,
    };
    for (const [name, handler] of Object.entries(handlers))
    {
        SetTileActionHandler(name, handler);
    }
    AttachTileContextMenu(document);
}
