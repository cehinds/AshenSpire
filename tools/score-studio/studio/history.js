// Undo and redo snapshots, and whether the studio holds edits the repo does not.
import { state, StudioUi } from './studioState.js';
import { BuildScoringDiff } from './scoringPersistence.js';
import { PendingWeightCount } from './weightStaging.js';
import { SyncAllViews } from './views.js';
import { studioCardOverrides } from './studioCore.js';
import { SaveDraft } from './draft.js';
import { StudioText } from '../studioText.js';

export const DRAFT_STATUS_ID = 'draft-status';
const UNDO_DEPTH = 40;
const UNDO_BUTTON_ID = 'btn-undo';
const REDO_BUTTON_ID = 'btn-redo';
const CLICK_EVENT = 'click';
const LOADING_CLASS = 'is-loading';
const DIRTY_CLASS = 'is-dirty';
const DirtyStatusKey = Object.freeze({
    synced: 'menus.draftStatus.synced',
    unsaved: 'menus.draftStatus.unsaved',
    storageFull: 'menus.draftStatus.storageFull',
    autoSaved: 'menus.draftStatus.autoSaved',
});
const UNDO_STACK = 'undoStack';
const REDO_STACK = 'redoStack';

function hasCustomEntries(list)
{
    return (list || []).length > 0;
}

function dirtyStatusKey(dirty)
{
    if (!dirty)
    {
        return DirtyStatusKey.synced;
    }
    if (!state.autosave)
    {
        return DirtyStatusKey.unsaved;
    }
    return state.draftStorageFailed
        ? DirtyStatusKey.storageFull
        : DirtyStatusKey.autoSaved;
}

function restoreOptionalFields(snapshot)
{
    if (Array.isArray(snapshot.items))
    {
        state.items = snapshot.items;
    }
    if (snapshot.itemArtLayers?.layers)
    {
        state.itemArtLayers = snapshot.itemArtLayers;
    }
    if (Array.isArray(snapshot.customClasses))
    {
        state.customClasses = snapshot.customClasses;
    }
    if (Array.isArray(snapshot.customDecks))
    {
        state.customDecks = snapshot.customDecks;
    }
}

// Moves one snapshot from one stack to the other, keeping the current state on the other side.
function stepHistory(sourceStackKey, targetStackKey)
{
    if (!state[sourceStackKey].length)
    {
        return;
    }
    state[targetStackKey].push(SnapshotState());
    RestoreSnapshot(state[sourceStackKey].pop());
    UpdateUndoButtons();
}

/** The undoable content as JSON; view state stays out. */
export function SnapshotState()
{
    return JSON.stringify({
        scoring: state.scoring,
        baselineRanks: state.baselineRanks,
        cards: state.cards,
        items: state.items,
        artLayers: state.artLayers,
        itemArtLayers: state.itemArtLayers,
        customClasses: state.customClasses,
        customDecks: state.customDecks,
        subclassCatalog: state.subclassCatalog,
        templates: state.templates,
    });
}

export function UpdateUndoButtons()
{
    document.getElementById(UNDO_BUTTON_ID).disabled = state.undoStack.length === 0;
    document.getElementById(REDO_BUTTON_ID).disabled = state.redoStack.length === 0;
}

/** Records an undo point for the state as it is now. Call before mutating; SaveDraft() after. */
export function PushHistory()
{
    state.undoStack.push(SnapshotState());
    if (state.undoStack.length > UNDO_DEPTH)
    {
        state.undoStack.shift();
    }
    state.redoStack = [];
    UpdateUndoButtons();
}

export function EditedCards()
{
    return state.cards.filter(card => card._edited || card._custom);
}

export function EditedItems()
{
    return state.items.filter(item => item._edited);
}

export function WeightChangeCount()
{
    return BuildScoringDiff().length;
}

export function ArtLayersChanged()
{
    const cardLayersChanged = JSON.stringify(state.artLayers)
        !== JSON.stringify(state.repoArtLayers);
    const itemLayersChanged = JSON.stringify(state.itemArtLayers)
        !== JSON.stringify(state.repoItemArtLayers);
    return cardLayersChanged || itemLayersChanged;
}

/** Shipped Core cards no longer in the list (Replace everything removed them). */
export function RemovedCoreIds()
{
    const present = new Set(state.cards.map(card => card.id));
    return state.coreCardIds.filter(id => !present.has(id));
}

export function IsDirty()
{
    return RemovedCoreIds().length > 0
        || WeightChangeCount() > 0
        || PendingWeightCount() > 0
        || EditedCards().length > 0
        || EditedItems().length > 0
        || hasCustomEntries(state.customClasses)
        || hasCustomEntries(state.customDecks)
        || ArtLayersChanged()
        || Boolean(StudioUi.cardTemplatesUi?.changed());
}

export function RefreshDirtyStatus()
{
    const pill = document.getElementById(DRAFT_STATUS_ID);
    const dirty = IsDirty();
    pill.classList.remove(LOADING_CLASS);
    pill.classList.toggle(DIRTY_CLASS, dirty);
    pill.textContent = StudioText(dirtyStatusKey(dirty));
    StudioUi.studioSaveUi?.decoratePill(pill);
}

export function RestoreSnapshot(snapshotText)
{
    const snapshot = JSON.parse(snapshotText);
    state.scoring = snapshot.scoring;
    state.baselineRanks = structuredClone(snapshot.baselineRanks || {});
    state.cards = snapshot.cards;
    state.artLayers = snapshot.artLayers;
    restoreOptionalFields(snapshot);
    state.subclassCatalog = snapshot.subclassCatalog || null;
    if (Array.isArray(snapshot.templates))
    {
        state.templates = snapshot.templates;
    }
    studioCardOverrides.clear();
    // SyncAllViews reconciles the active card and item with the restored content.
    SyncAllViews();
    SaveDraft();
}

/** The Undo and Redo buttons. */
export function Wire()
{
    document.getElementById(UNDO_BUTTON_ID).addEventListener(CLICK_EVENT, () =>
    {
        stepHistory(UNDO_STACK, REDO_STACK);
    });
    document.getElementById(REDO_BUTTON_ID).addEventListener(CLICK_EVENT, () =>
    {
        stepHistory(REDO_STACK, UNDO_STACK);
    });
}
