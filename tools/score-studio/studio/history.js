// Undo and redo snapshots, and whether the studio holds edits the repo does not.
import { state, StudioUi } from './studioState.js';
import { BuildScoringDiff } from './scoringPersistence.js';
import { PendingWeightCount } from './weightStaging.js';
import { SyncAllViews } from './views.js';
import { studioCardOverrides } from './studioCore.js';
import { SaveDraft } from './draft.js';
import {
    ListLoadouts,
    LoadoutsChanged,
    OnLoadoutsChanged,
    ReplaceLoadouts,
    SetLoadoutBeforeChange,
} from '../loadoutStore.js';
import { StudioText } from '../studioText.js';
import historyTable from './history.json' with { type: 'json' };
import { BindControls } from './kit/controlBinder.js';
import { WeightSettingsChanged } from './weightSettingsState.js';
import { JumpStacks } from './history/historyStacks.js';
import { EmitStudioEvent, StudioEventNames } from './studioEvents.js';

export const DRAFT_STATUS_ID = 'draft-status';
const UNDO_DEPTH = 40;
const buttonIds = historyTable.buttonIds;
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
const ONE_STEP = 1;
let revision = 0;
const HistoryActions = Object.freeze({
    undo: () =>
    {
        jumpHistory(UNDO_STACK, REDO_STACK, ONE_STEP);
    },
    redo: () =>
    {
        jumpHistory(REDO_STACK, UNDO_STACK, ONE_STEP);
    },
});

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
    if (snapshot.galleryOrder)
    {
        state.galleryOrder = snapshot.galleryOrder;
    }
    if (Array.isArray(snapshot.loadouts))
    {
        ReplaceLoadouts(snapshot.loadouts);
    }
}

// Moves count states from one stack to the other and restores the target once: one view sync
// and one draft save, however far the jump goes.
function jumpHistory(sourceStackKey, targetStackKey, count)
{
    if (!count || !state[sourceStackKey].length)
    {
        return;
    }
    const target = JumpStacks({
        source: state[sourceStackKey],
        destination: state[targetStackKey],
        count,
        current: SnapshotState(),
    });
    if (target === null)
    {
        return;
    }
    RestoreSnapshot(target);
    revision += 1;
    EmitStudioEvent(StudioEventNames.historyStep);
    EmitStudioEvent(StudioEventNames.history);
    UpdateUndoButtons();
}

// The undoable content as JSON; view state stays out.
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
        loadouts: ListLoadouts(),
        galleryOrder: state.galleryOrder,
        subclassCatalog: state.subclassCatalog,
        templates: state.templates,
    });
}

/** Undoes the last recorded change, as the Undo button does. */
export function UndoLast()
{
    HistoryActions.undo();
}

export function UpdateUndoButtons()
{
    document.getElementById(buttonIds.undo).disabled = state.undoStack.length === 0;
    document.getElementById(buttonIds.redo).disabled = state.redoStack.length === 0;
}

// Records an undo point for the state as it is now. Call before mutating; SaveDraft() after.
export function PushHistory()
{
    state.undoStack.push(SnapshotState());
    if (state.undoStack.length > UNDO_DEPTH)
    {
        state.undoStack.shift();
    }
    state.redoStack = [];
    revision += 1;
    EmitStudioEvent(StudioEventNames.history);
    UpdateUndoButtons();
}

/** Changes whenever an undo point is recorded or a step is taken; cheap to poll. */
export function HistoryRevision()
{
    return revision;
}

/** The stacks and the state as it is now, for the History pane's timeline. */
export function HistorySnapshots()
{
    return {
        undoStack: state.undoStack,
        redoStack: state.redoStack,
        current: SnapshotState(),
    };
}

/** Jumps back and forward by these counts, restoring the target state once. */
export function StepHistory({ undo, redo })
{
    jumpHistory(UNDO_STACK, REDO_STACK, undo);
    jumpHistory(REDO_STACK, UNDO_STACK, redo);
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

// Shipped Core cards no longer in the list (Replace everything removed them).
export function RemovedCoreIds()
{
    const present = new Set(state.cards.map(card => card.id));
    return state.coreCardIds.filter(id => !present.has(id));
}

// Game rules files edited without the editor server and not yet written to the game.
export function GameContentCount()
{
    return Object.keys(state.gameContent || {}).length;
}

// Edits the game does not ship; custom decks are counted apart because the game ships some.
export function HasUnshippedEdits()
{
    return RemovedCoreIds().length > 0
        || WeightChangeCount() > 0
        || PendingWeightCount() > 0
        || EditedCards().length > 0
        || EditedItems().length > 0
        || hasCustomEntries(state.customClasses)
        || ArtLayersChanged()
        || WeightSettingsChanged()
        || GameContentCount() > 0
        || Boolean(StudioUi.cardTemplatesUi?.changed());
}

export function IsDirty()
{
    return HasUnshippedEdits()
        || hasCustomEntries(state.customDecks)
        || LoadoutsChanged();
}

export function RefreshDirtyStatus()
{
    const pill = document.getElementById(DRAFT_STATUS_ID);
    const dirty = IsDirty();
    pill.classList.remove(LOADING_CLASS);
    pill.classList.toggle(DIRTY_CLASS, dirty);
    pill.textContent = StudioText(dirtyStatusKey(dirty));
    EmitStudioEvent(StudioEventNames.draft);
    StudioUi.studioSaveUi?.decoratePill(pill);
    StudioUi.cardSaveButtonUi?.refresh();
    StudioUi.deckWorkspaceUi?.refreshSave();
    StudioUi.projectUi?.refresh();
    StudioUi.deckFileUi?.refresh();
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

// A loadout edit records its undo point first and keeps the draft after, as every edit does.
function wireLoadouts()
{
    SetLoadoutBeforeChange(PushHistory);
    OnLoadoutsChanged(() =>
    {
        RefreshDirtyStatus();
        SaveDraft();
    });
}

// The Undo and Redo buttons, from history.json's bindings.
export function Wire()
{
    wireLoadouts();
    BindControls(
        historyTable.bindings,
        HistoryActions,
        { ids: buttonIds },
    );
}
