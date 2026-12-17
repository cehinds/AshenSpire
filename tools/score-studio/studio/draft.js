// The local draft: a debounced temp copy of the studio's edits in localStorage.
import { EmitStudioEvent, StudioEventNames } from './studioEvents.js';
import { state, StudioUi } from './studioState.js';
import {
    EditedCards,
    EditedItems,
    IsDirty,
    RefreshDirtyStatus,
    RemovedCoreIds,
} from './history.js';
import { SyncAutoNames } from './naming.js';
import draftConfig from './draft.json' with { type: 'json' };
import { BindControls } from './kit/controlBinder.js';
import { StorageKeys } from './kit/storage.js';
import { StudioSettings } from './kit/studioConfig.js';
import { ListLoadouts } from '../loadoutStore.js';
import {
    RemovedRecordsField,
    RemovedRecordsSnapshot,
} from './removedRecords.js';
import { DraftScope } from './draftScope.js';
import { ClearDraftAsClean, ClearHandoffMarker } from '../projects/projectHandoff.js';

const pagePath = globalThis.location?.pathname ?? '';
const draftScope = DraftScope(pagePath, draftConfig.entryPath);
export const DRAFT_STORAGE_KEY = `${StorageKeys.draft}${draftScope}`;
const HIDDEN_VISIBILITY = draftConfig.hiddenVisibility;

function draftRecord()
{
    const studioSaveUi = StudioUi.studioSaveUi;
    return {
        savedAt: new Date().toISOString(),
        scoring: state.scoring,
        pendingScoring: state.pendingScoring,
        pendingBase: state.pendingBase,
        artLayers: state.artLayers,
        itemArtLayers: state.itemArtLayers,
        customCards: EditedCards(),
        editedItems: EditedItems(),
        removedCardIds: RemovedCoreIds(),
        [RemovedRecordsField]: RemovedRecordsSnapshot(),
        generatorSettings: state.generatorSettings,
        customClasses: state.customClasses,
        customDecks: state.customDecks,
        characterOverrides: state.characterOverrides,
        loadouts: ListLoadouts(),
        galleryOrder: state.galleryOrder,
        subclassCatalog: state.subclassCatalog,
        templates: state.templates,
        creationLinks: state.creationLinks,
        weightSettings: state.weightSettings,
        gameContent: state.gameContent,
        recentFeatures: state.recentFeatures,
        gameRulesLayout: state.gameRulesLayout,
        gameContentBases: state.gameContentBases,
        sectionOrder: state.sectionOrder,
        studioSaveRevision: studioSaveUi?.revision() ?? null,
    };
}

/** The workspace as the draft stores it; a project keeps this as its snapshot. */
export function DraftSnapshot()
{
    return draftRecord();
}

// A clean studio with nothing unsaved in the save files keeps no draft.
function writeOrClearDraft()
{
    const keepsDraft = IsDirty() || Boolean(StudioUi.studioSaveUi?.hasUnsavedChanges());
    if (!keepsDraft)
    {
        ClearDraftAsClean(localStorage, {
            scope: draftScope,
            draft: DRAFT_STORAGE_KEY,
        });
        return;
    }
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftRecord()));
    ClearHandoffMarker(localStorage, draftScope);
}

function flushWhenHidden()
{
    if (document.visibilityState === HIDDEN_VISIBILITY)
    {
        FlushDraft();
    }
}

/** Writes or clears the draft now, cancelling any pending debounced write. */
export function WriteDraftNow()
{
    clearTimeout(StudioUi.draftTimer);
    StudioUi.draftPending = false;
    state.draftStorageFailed = false;
    if (state.autosave)
    {
        try
        {
            writeOrClearDraft();
        }
        catch
        {
            state.draftStorageFailed = true;
        }
    }
    RefreshDirtyStatus();
}

/** Saves the local draft after a change has been applied, debounced so typing stays cheap. */
export function SaveDraft({ autoName = true } = {})
{
    // Every mutation ends here, so auto-named cards follow edits, weight changes and loads.
    // An edit that asks not to rename (typing a name or card text) passes autoName: false.
    if (autoName !== false)
    {
        SyncAutoNames();
    }
    EmitStudioEvent(StudioEventNames.content);
    clearTimeout(StudioUi.draftTimer);
    StudioUi.draftPending = true;
    StudioUi.draftTimer = setTimeout(WriteDraftNow, StudioSettings.timing.draftSaveDelayMs);
}

/** Writes a pending draft at once, so closing or hiding the tab mid-debounce loses nothing. */
export function FlushDraft()
{
    if (StudioUi.draftPending)
    {
        WriteDraftNow();
    }
}

/** Drops the local draft and any save waiting to write it, as Switch anyway does. */
export function DiscardDraft()
{
    clearTimeout(StudioUi.draftTimer);
    StudioUi.draftPending = false;
    try
    {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
    catch
    {
        state.draftStorageFailed = true;
    }
}

/** Stores a draft object as it is, such as one settled by the draft-or-saved choice. */
export function StoreDraft(draft)
{
    try
    {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
        ClearHandoffMarker(localStorage, draftScope);
        state.draftStorageFailed = false;
    }
    catch
    {
        state.draftStorageFailed = true;
    }
}

/** Flushes a pending draft save when the tab is hidden or closed, from draft.json's bindings. */
export function Wire()
{
    const actions = {
        flush: FlushDraft,
        flushWhenHidden,
    };
    BindControls(draftConfig.bindings, actions);
}
