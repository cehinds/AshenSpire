// Starts the Studio's projects at boot: picks where they are kept, opens the project the last
// visit left open, and gives the menus and the title-bar label their handles on StudioUi.
import { SetReviewCheckpoint } from '../studio/workspace/review/checkpoint.js';
import { StorageKeys } from '../studio/kit/storage.js';
import {
    DRAFT_STORAGE_KEY,
    DraftSnapshot,
} from '../studio/draft.js';
import {
    HasUnshippedEdits,
    SnapshotState,
    RefreshDirtyStatus,
    RemovedCoreIds,
} from '../studio/history.js';
import { NormalizeStudioCard } from '../studio/cardModel.js';
import { StudioSaveFileNames } from '../studioSaveFiles.js';
import { SaveGameFiles } from '../studio/menuBuilder.js';
import {
    state,
    StudioUi,
} from '../studio/studioState.js';
import {
    Clone,
    registries,
} from '../studio/studioCore.js';
import { studioDecks as shippedDecks } from '../../../src/content/generated/studioDecks.js';
import { BuildProjectGameChanges } from './projectChanges.js';
import { Toast } from '../studio/toast.js';
import { isLocalServer } from '../studio/studioEnv.js';
import {
    CommitFocusedField,
    FetchStudioJson,
} from '../studioSaveUi.js';
import { IsTextEntry } from '../studio/shortcuts.js';
import { downloadJsonFile } from '../studioToolsModal.js';
import {
    ReadWorkingContext,
    WorkingContextKey,
} from '../workingContext.js';
import {
    CreateFileBackend,
    CreateIndexedDbBackend,
    CreateMemoryBackend,
} from './projectBackends.js';
import {
    DefaultProjectId,
    ProjectStorageNames,
} from './projectFormat.js';
import { ProjectStore } from './projectStore.js';
import {
    HandoffMarkerKey,
    LoadHandoffDraft,
} from './projectHandoff.js';
import handlerConfig from '../studio/tileActionHandlers.json' with { type: 'json' };
import { GameBuiltinRecordsOf } from '../studio/workspace/kinds/kindRecords.js';
import { BuildStartSnapshot } from './projectStartSnapshot.js';
import { StartOptionUi } from './startOptionUi.js';
import { LoadStartOptions } from './startOptions/startOptions.js';
import { ProjectSession } from './projectSession.js';
import { ProjectUi } from './projectUi.js';
import { StudioText } from '../studioText.js';
import { NotifyRunTargetChanged } from '../studio/deployRunTarget.js';
import {
    ClearProjectOverlay,
    SyncProjectOverlay,
} from '../studio/projectOverlayRun.js';

function isoNow()
{
    return new Date().toISOString();
}

// The game's scoring and art with no edits: what a new project starts from before it clears.
function freshGameSnapshot()
{
    return {
        savedAt: isoNow(),
        scoring: Clone(state.repoScoring),
        artLayers: Clone(state.repoArtLayers),
        itemArtLayers: Clone(state.repoItemArtLayers),
        customCards: [],
        editedItems: [],
        customClasses: [],
        templates: [],
        creationLinks: [],
    };
}

// The ids a project can drop for a record kind: cards and items are Studio lists, the rest are
// the kind's built-in records.
const builtinIdSources = {
    [handlerConfig.kinds.card]: () => [...state.coreCardIds],
    [handlerConfig.kinds.item]: () => Object.keys(state.defaultItemNames),
};

function builtinIdsOf(recordKind)
{
    const source = builtinIdSources[recordKind];
    return source
        ? source()
        : GameBuiltinRecordsOf(recordKind).map(record => record.id);
}

function startSnapshot(recipe)
{
    return BuildStartSnapshot(recipe, {
        freshGame: freshGameSnapshot,
        builtinIds: builtinIdsOf,
    });
}

// Filled by InitProjects before any project can be created.
let startOptions = [];

// The page is about to reload into another project: nothing may write over what was just stored.
function freezeStorage()
{
    clearTimeout(StudioUi.draftTimer);
    StudioUi.draftPending = false;
    StudioUi.workingContextReady = false;
    state.autosave = false;
}

async function chooseBackend()
{
    const fileBackend = isLocalServer
        ? await CreateFileBackend(FetchStudioJson)
        : null;
    if (fileBackend)
    {
        return fileBackend;
    }
    return globalThis.indexedDB
        ? CreateIndexedDbBackend()
        : CreateMemoryBackend();
}

// Unsaved against the game and the saved files: any shipped-file change or unshipped edit.
function isStudioDirty()
{
    return Boolean(StudioUi.studioSaveUi?.hasChangedFiles()) || HasUnshippedEdits();
}

function createSession(backend)
{
    const scope = DRAFT_STORAGE_KEY.slice(StorageKeys.draft.length);
    return new ProjectSession({
        store: new ProjectStore({ backend }),
        storage: localStorage,
        keys: {
            draft: DRAFT_STORAGE_KEY,
            workingContext: WorkingContextKey,
            scope,
        },
        snapshot: DraftSnapshot,
        workingContext: () => ReadWorkingContext(localStorage),
        isStudioDirty,
        saveGame: SaveGameFiles,
        discardPendingDraft: freezeStorage,
        revision: () => StudioUi.studioSaveUi?.revision() ?? null,
        startSnapshot,
        startOptions: () => startOptions,
        currentDecks: () => state.customDecks,
        decksDifferFromFile: () => Boolean(
            StudioUi.studioSaveUi?.hasUnsavedFile(StudioSaveFileNames.Decks),
        ),
        captureReview: SnapshotState,
        onRenamed: RefreshDirtyStatus,
        onSaved: checkpoint =>
        {
            SetReviewCheckpoint(checkpoint, true);
            RefreshDirtyStatus();
        },
        draftRestored: () => StudioUi.draftRestored,
        handoffApplied: () => Boolean(StudioUi.handoffDraft),
        commitFocusedField: () => CommitFocusedField(IsTextEntry),
        isAutosaveOn: () => state.autosave,
        confirmSwitch: (name) => StudioUi.projectUi.ConfirmSwitch(name),
        toast: Toast,
        notify: (message) => StudioUi.projectUi.Notify(message),
        reload: () => location.reload(),
        download: downloadJsonFile,
        now: isoNow,
    });
}

// Storage that cannot open (a private window, blocked data) leaves the projects in memory.
async function openSession()
{
    const session = createSession(await chooseBackend());
    try
    {
        const { recoveredFrom } = await session.Init();
        return {
            session,
            recoveredFrom,
        };
    }
    catch (error)
    {
        Toast(StudioText(
            'projects.toast.storageFailed',
            { message: error.message },
        ));
        const fallback = createSession(CreateMemoryBackend());
        const { recoveredFrom } = await fallback.Init();
        return {
            session: fallback,
            recoveredFrom,
        };
    }
}

/** At boot, before the draft restores: a saved project wins when its draft is stale or missing. */
export async function ReconcileProjectDraft()
{
    const scope = DRAFT_STORAGE_KEY.slice(StorageKeys.draft.length);
    const hasMarker = Boolean(localStorage.getItem(HandoffMarkerKey(scope)));
    const hasDraft = localStorage.getItem(DRAFT_STORAGE_KEY) !== null;
    if (!hasMarker && hasDraft)
    {
        return;
    }
    try
    {
        const store = new ProjectStore({ backend: await chooseBackend() });
        const draft = await LoadHandoffDraft({
            storage: localStorage,
            keys: {
                scope,
                draft: DRAFT_STORAGE_KEY,
            },
            activeId: localStorage.getItem(`${ProjectStorageNames.activeIdName}${scope}`),
            defaultId: DefaultProjectId,
            readRecord: (id) => store.Read(id),
            revision: () => StudioUi.studioSaveUi?.revision() ?? null,
        });
        StudioUi.handoffDraft = draft;
    }
    catch
    {
        // A store that cannot be read leaves the draft path as it was.
    }
}

function gameCardOf(id)
{
    if (!registries.cards.has(id))
    {
        return null;
    }
    return NormalizeStudioCard(Clone(registries.cards.get(id)));
}

function computeProjectGameChanges()
{
    return BuildProjectGameChanges({
        cards: state.cards,
        gameCardOf,
        removedCardIds: RemovedCoreIds(),
        customDecks: state.customDecks,
        shippedDecks: shippedDecks?.decks || [],
        scoring: state.scoring,
        repoScoring: state.repoScoring,
        gameContent: state.gameContent,
        gameContentBases: state.gameContentBases,
    });
}

// The game's own project plays the game's own rules, so an overlay left on by a project ends;
// every Run control repaints for the project now open.
function settleProjectOverlay(session)
{
    if (session.IsDefault())
    {
        ClearProjectOverlay();
    }
    else
    {
        SyncProjectOverlay();
    }
    NotifyRunTargetChanged();
}

/** Opens the last project and wires File > New project, Load project and Export project. */
export async function InitProjects()
{
    const loadedOptions = await LoadStartOptions();
    startOptions = loadedOptions.options;
    loadedOptions.errors.forEach(message => Toast(message));
    const opened = await openSession();
    StudioUi.projectSession = opened.session;
    settleProjectOverlay(opened.session);
    StudioUi.projectUi = new ProjectUi({
        session: opened.session,
        toast: Toast,
        isLocalServer,
        computeChanges: computeProjectGameChanges,
        startOptions: () => startOptions,
        startOptionUi: new StartOptionUi({
            fetchJson: FetchStudioJson,
            snapshot: DraftSnapshot,
            notify: message => StudioUi.projectUi.Notify(message),
            toast: Toast,
            setOptions: options =>
            {
                startOptions = options;
            },
        }),
    });
    StudioUi.projectUi.paintNow();
    if (opened.recoveredFrom)
    {
        await StudioUi.projectUi.Notify(StudioText(
            'projects.recovered.message',
            {
                id: opened.recoveredFrom,
                name: opened.session.Name,
            },
        ));
    }
}
