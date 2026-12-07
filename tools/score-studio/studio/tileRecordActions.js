// Tile actions on one record: edit, duplicate and delete.
import handlerConfig from './tileActionHandlers.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { RunTileAction } from './kit/tileActions.js';
import { PruneSelection } from './gallerySelection.js';
import { PushHistory } from './history.js';
import { Toast } from './toast.js';
import { SelectStudioCard, SelectStudioItem } from './cardGallery.js';
import { RunPaneAction } from './paneActionHandlers.js';
import { ConfirmDeckChange } from '../deckConfirm.js';
import { DuplicateDeck } from '../deckActions.js';
import { ShowInspectedRecord } from './workspace/inspector/inspectorState.js';
import {
    DeleteRecord,
    DuplicateRecord,
    ToggleActiveRecord,
} from './workspace/kinds/kindActions.js';
import { IsBuiltinRecord } from './workspace/kinds/kindRecords.js';
import {
    CreateLoadout,
    GetLoadout,
    ListLoadouts,
    RemoveItemsFromLoadout,
    RemoveLoadout,
    RunWithoutUndoPoint,
} from '../loadoutStore.js';
import {
    afterStateChange,
    nameOf,
    partWords,
    say,
    undoToast,
} from './tileActionShared.js';

const {
    actions,
    paneActions,
    kinds,
    text,
} = handlerConfig;

export function editTile({ kind, id })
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
    else if (kind === kinds.loadout)
    {
        RunTileAction(actions.editLoadout, { id });
    }
    else
    {
        ShowInspectedRecord(kind, id);
    }
}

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
        // The draft keeps only edited items, so a new copy counts as one.
        _edited: true,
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
        boxArt: source.boxArt,
    });
    Toast(say(text.duplicated, { name }));
}

export function duplicateTile({ kind, id })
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
    else if (kind === kinds.loadout)
    {
        duplicateLoadout(id);
    }
    else
    {
        DuplicateRecord(kind, id);
    }
}

async function confirmDelete(name)
{
    const asked = partWords(
        [text.confirmDelete],
        handlerConfig.confirmParts,
        { name },
    );
    return ConfirmDeckChange(document, asked);
}

// A built-in item is refused before any question is asked.
function refusesBuiltInItem(kind, id)
{
    if (kind !== kinds.item)
    {
        return false;
    }
    const entry = state.items.find(item => item.key === id);
    if (entry?._custom)
    {
        return false;
    }
    Toast(say(text.cannotDelete, { name: nameOf(kinds.item, id) }));
    return true;
}

// A record the game owns is refused before any question is asked.
function refusesBuiltInRecord(kind, id)
{
    if (!IsBuiltinRecord(kind, id))
    {
        return false;
    }
    Toast(say(text.cannotDelete, { name: nameOf(kind, id) }));
    return true;
}

function removeItemWithHistory(id)
{
    PushHistory();
    state.items = state.items.filter(item => item.key !== id);
    PruneSelection(kinds.item, state.items.map(item => item.key));
    RunWithoutUndoPoint(() => dropFromLoadouts(id));
    return true;
}

// The same undo point covers the loadouts, so no loadout keeps a key with no definition.
function dropFromLoadouts(itemKey)
{
    ListLoadouts()
        .filter(loadout => loadout.itemKeys.includes(itemKey))
        .forEach(loadout => RemoveItemsFromLoadout(loadout.id, [itemKey]));
}

function finishRemoval()
{
    afterStateChange();
    return true;
}

function removeRecord(kind, id)
{
    if (kind === kinds.loadout)
    {
        return RemoveLoadout(id);
    }
    if (kind === kinds.class || kind === kinds.character)
    {
        return DeleteRecord(kind, id, { announce: false });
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

export async function deleteTile({ kind, id })
{
    if (kind === kinds.card)
    {
        SelectStudioCard(id);
        RunPaneAction(paneActions.delete, {});
        return;
    }
    if (refusesBuiltInItem(kind, id) || refusesBuiltInRecord(kind, id))
    {
        return;
    }
    const name = nameOf(kind, id);
    if (await confirmDelete(name) && removeRecord(kind, id))
    {
        undoToast(say(text.deleted, { name }));
    }
}

/** Makes the deck the active deck list, or clears it when it already is, and says which. */
export function setActiveTile({ kind, id })
{
    const name = nameOf(kind, id);
    const nowActive = ToggleActiveRecord(kind, id);
    Toast(say(
        nowActive
            ? text.activeSet
            : text.activeCleared,
        { name },
    ));
}
