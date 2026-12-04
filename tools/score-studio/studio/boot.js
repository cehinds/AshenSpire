// Boots Score Studio: loads the manifest's modules, the card pool and items, builds the menus,
// wires every module in manifest order, starts the tool UIs, then loads saved work and the draft.
import bootTable from './boot.json' with { type: 'json' };
import {
    ClearBootReloads,
    IsModuleDownloadFailure,
    ReloadAfterLoadFailure,
} from '../bootReload.js';
import { state, StudioUi } from './studioState.js';
import {
    BuildCardList,
    Clone,
} from './studioCore.js';
import {
    LoadStudioModules,
    StudioModuleFlags,
    WireBootModules,
} from './studioModuleLoader.js';
import { InitStoredFeatures } from './features/featureStorage.js';
import {
    LOADING_SHOT_MODE,
    SetCardsLoading,
    SetItemsLoading,
} from './loadingUi.js';
import { RefreshDirtyStatus } from './history.js';
import { LoadStoredNameSets } from './nameSetsUi.js';
import {
    RevealActiveTile,
    RestoreCardViewState,
    SaveWorkingContext,
    SelectStudioCard,
    SelectStudioItem,
} from './cardGallery.js';
import { ShowGallery } from './galleryView.js';
import { RestoreSharedAllState } from './gallerySections.js';
import { SyncAllViews } from './views.js';
import { PopulateRebalanceStatusOptions } from './rebalancePreview.js';
import { InitSandboxEnemies } from './sandbox.js';
import {
    LoadFromRepo,
} from './scoringPersistence.js';
import { BuildStudioMenubar } from './menuBuilder.js';
import { CheckCardArt } from './artBanner.js';
import { LoadAbSlots } from './sandboxControls.js';
import { RestoreDraft } from './draftRestore.js';
import {
    InitSaveUi,
    InitTemplatesUi,
    InitToolUis,
} from './studioUis.js';
import {
    isLocalServer,
    NARROW_LAYOUT_QUERY,
} from './studioEnv.js';
import { InitDockWorkspace } from './dock/dockWorkspace.js';
import {
    InitWorkspace,
    IsWorkspaceOn,
    MarkWorkspaceReady,
} from './workspace/workspaceBoot.js';
import {
    ReadWorkingContext,
    ResolveWorkingContext,
    SelectionOptions,
} from '../workingContext.js';
import { buildItemRoster } from '../itemStudio.js';
import { DefaultNameSet } from '../nameSets.js';
import {
    InitProjects,
    ReconcileProjectDraft,
} from '../projects/projectPage.js';
import { StudioText } from '../studioText.js';
import { contentBundle } from '../../../src/content/index.js';
import { MeasurePoolShape } from '../../../src/model/cardPoolPlan.js';

const LOADING_MODE = 'loading';
const HIDDEN_CLASS = 'hidden';
const LOADING_CLASS = 'is-loading';
const DIRTY_CLASS = 'is-dirty';
const BootText = Object.freeze({
    cardsTitle: 'cardsTab.loading.title',
    cardsDetail: 'menus.boot.cardsDetail',
    itemsTitle: 'itemsTab.loading.title',
    itemsDetail: 'itemsTab.loading.detail',
    draftLoading: 'menus.topbar.draftLoading',
    webModeTip: 'menus.boot.webModeTip',
    unexpectedError: 'menus.boot.unexpectedError',
    cardsFailed: 'menus.boot.cardsFailed',
    itemsFailed: 'menus.boot.itemsFailed',
    loadFailed: 'menus.boot.loadFailed',
});

function draftPill()
{
    return document.getElementById(bootTable.draftStatusId);
}

// The loading screenshot mode stops here, with both galleries and the pill still loading.
function showLoading()
{
    SetCardsLoading(
        true,
        StudioText(BootText.cardsTitle),
        StudioText(BootText.cardsDetail),
    );
    SetItemsLoading(
        true,
        StudioText(BootText.itemsTitle),
        StudioText(BootText.itemsDetail),
    );
    if (LOADING_SHOT_MODE !== LOADING_MODE)
    {
        return false;
    }
    const pill = draftPill();
    if (pill)
    {
        pill.classList.add(LOADING_CLASS);
        pill.textContent = StudioText(BootText.draftLoading);
    }
    return true;
}

function loadContent()
{
    state.cards = BuildCardList();
    const roster = buildItemRoster(contentBundle);
    state.items = roster.items;
    state.itemRules = roster.rules;
    state.defaultItemNames = Object.fromEntries(state.items.map(item => [
        item.key,
        item.name,
    ]));
    // The first card and item until restoreWorkingContext runs after the draft.
    SelectStudioItem(state.items[0]?.key, SelectionOptions.Deferred);
    // Default names are the repo's authored names, taken before any draft is restored.
    state.defaultNameSet = DefaultNameSet(state.cards);
    LoadStoredNameSets();
    SelectStudioCard(state.cards[0]?.id, SelectionOptions.Deferred);
    state.repoArtLayers = Clone(state.artLayers);
    state.repoItemArtLayers = Clone(state.itemArtLayers);
    LoadAbSlots();
}

// Web mode (GitHub Pages): nothing can be written to the repo, so the repo controls go.
function applyWebMode()
{
    if (isLocalServer)
    {
        return;
    }
    const hiddenIds = bootTable.gameWriteButtonIds;
    for (const id of hiddenIds)
    {
        document.getElementById(id)?.classList.add(HIDDEN_CLASS);
    }
    document.querySelector(bootTable.webMode.hiddenSectionSelector)?.classList.add(HIDDEN_CLASS);
    draftPill().title = StudioText(BootText.webModeTip);
}

function measureCorePool()
{
    state.coreCardIds = state.cards.map(card => card.id);
    state.coreShape = MeasurePoolShape(state.cards, {
        rankOf: card => state.baselineRanks[card.id] ?? 0,
        scoring: state.repoScoring,
    });
}

// After boot: the stored gallery, card and item; a stored id that is gone takes the default.
function restoreWorkingContext()
{
    const saved = ReadWorkingContext(localStorage);
    const defaults = {
        gallery: StudioUi.activeGallery,
        cardId: state.selectedCardId ?? state.cards[0]?.id,
        itemKey: state.selectedItemKey ?? state.items[0]?.key,
    };
    const {
        gallery,
        cardId,
        itemKey,
        deckId,
        deckSearch,
        deckCardId,
        cardSearch,
        cardFilters,
    } = ResolveWorkingContext(
        saved,
        state,
        defaults,
    );
    SelectStudioItem(itemKey);
    SelectStudioCard(cardId);
    RestoreCardViewState({
        cardSearch,
        cardFilters,
    });
    RestoreSharedAllState(cardSearch);
    StudioUi.deckListPanelUi?.restore({
        deckId,
        search: deckSearch,
        expandedCardId: deckCardId,
    });
    if (gallery !== StudioUi.activeGallery)
    {
        ShowGallery(gallery);
    }
    else
    {
        RevealActiveTile(gallery);
    }
    StudioUi.deckWorkspaceUi?.refresh();
    StudioUi.deckFileUi?.refresh();
    StudioUi.workingContextReady = true;
    SaveWorkingContext();
}

// The game content, then the Studio's own saved files, then the draft over both.
async function loadSavedWork()
{
    await LoadFromRepo(state.repoPath);
    measureCorePool();
    await StudioUi.studioSaveUi.loadSavedFiles();
    await ReconcileProjectDraft();
    const restoredDraft = await RestoreDraft();
    StudioUi.draftRestored = restoredDraft;
    if (!restoredDraft)
    {
        StudioUi.studioSaveUi.applySavedFiles({ draftApplies: false });
        SyncAllViews();
        RefreshDirtyStatus();
    }
    restoreWorkingContext();
    await InitProjects();
}

// The workspace page, or the dock workspace when on, must exist before the tool UIs mount.
function initPanes()
{
    if (IsWorkspaceOn())
    {
        InitWorkspace();
        return;
    }
    InitDockWorkspace({ narrowQuery: NARROW_LAYOUT_QUERY });
}

async function boot()
{
    if (showLoading())
    {
        return;
    }
    await LoadStudioModules();
    InitStoredFeatures(StudioModuleFlags());
    loadContent();
    InitSaveUi();
    InitSandboxEnemies();
    PopulateRebalanceStatusOptions();
    BuildStudioMenubar();
    WireBootModules();
    initPanes();
    InitToolUis();
    applyWebMode();
    InitTemplatesUi();
    await loadSavedWork();
    MarkWorkspaceReady();
}

function showBootFailure(error)
{
    const message = error?.message || StudioText(BootText.unexpectedError);
    SetCardsLoading(
        true,
        StudioText(BootText.cardsFailed),
        message,
        { error: true },
    );
    SetItemsLoading(
        true,
        StudioText(BootText.itemsFailed),
        message,
        { error: true },
    );
    const pill = draftPill();
    if (pill)
    {
        pill.classList.remove(LOADING_CLASS);
        pill.classList.add(DIRTY_CLASS);
        pill.textContent = StudioText(BootText.loadFailed);
    }
}

// A module that did not download is retried by reloading; any other error is shown.
function reloadOrShowFailure(error)
{
    if (IsModuleDownloadFailure(error) && ReloadAfterLoadFailure())
    {
        return;
    }
    showBootFailure(error);
}

/** Boots the studio, checks the card art afterwards, and shows a failure in the galleries. */
export function BootStudio()
{
    return boot()
        .then(() =>
        {
            if (LOADING_SHOT_MODE !== LOADING_MODE)
            {
                return CheckCardArt();
            }
        })
        .then(ClearBootReloads)
        .catch(reloadOrShowFailure);
}
