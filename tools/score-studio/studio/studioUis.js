// Starts the Studio's tool UIs at boot and hands each one the studio functions it calls: File >
// Save, the tools dialogs, subclass lists, card selection, deck lists, the dock and templates.
import { state, StudioUi } from './studioState.js';
import {
    Clone,
    studioCardOverrides,
} from './studioCore.js';
import { Toast } from './toast.js';
import {
    PushHistory,
    RefreshDirtyStatus,
} from './history.js';
import {
    FlushDraft,
    SaveDraft,
    StoreDraft,
    WriteDraftNow,
} from './draft.js';
import {
    CardDefToFace,
    LIVE_ID_PREFIX,
    NormalizeStudioCard,
    ScoreCardEntry,
} from './cardModel.js';
import {
    ClearGalleryFilters,
    GetFilteredCards,
    IsHiddenByFilters,
    RenderCardsGrid,
    SaveWorkingContext,
    SelectStudioCard,
    SelectStudioItem,
} from './cardGallery.js';
import { ShowGallery } from './galleryView.js';
import {
    SetCustomizationView,
    SyncAllViews,
} from './views.js';
import { AutoNameSelectedCards } from './naming.js';
import {
    AdjustStaminaCost,
    SetCardsRarity,
} from './deckCardEdits.js';
import {
    CardMenuActions,
    TemplateCardProblem,
} from './cardJsonDialog.js';
import { PrepareCardEdit } from './cardEdit.js';
import { RenderWeights } from './weightsPanel.js';
import { OpenGameRules } from './gameRulesHost.js';
import {
    PopulateRebalanceStanceOptions,
    PrepareRebalanceCommit,
    RenderRebalancePreview,
    WithRebalancePreviewRegistry,
} from './rebalancePreview.js';
import {
    CardStanceChoices,
    CardStanceTagMap,
} from './stanceTags.js';
import {
    GetFilteredItems,
    RenderItemsGrid,
} from './itemsGallery.js';
import { RenderArtTab } from './artTab.js';
import { CardIconsView } from './cardIconsView.js';
import cardIconsViewConfig from './cardIconsView.json' with { type: 'json' };
import {
    EnsurePlayViewLoaded,
    PLAY_HOST_ID,
    PLAY_VIEW_ID,
} from './playView.js';
import { MatchingCustomLayers } from './artLayers.js';
import { RefreshCommandStates } from './menus.js';
import { IsTextEntry } from './shortcuts.js';
import {
    UpdateFilterCount,
    UpdateItemFilterCount,
} from './filterPanel.js';
import {
    CreateBlankCard,
    CreateCardFromTemplate,
} from './cardCommands.js';
import { RenderContextFields } from './contextFields.js';
import {
    isLocalServer,
    NARROW_LAYOUT_QUERY,
} from './studioEnv.js';
import {
    downloadJsonFile,
    initStudioToolsModals,
} from '../studioToolsModal.js';
import { initSubclassCatalogUi } from '../subclassCatalog.js';
import { initCardSelectionUi } from '../cardSelection.js';
import { initCardEditorDock } from '../cardEditorDock.js';
import { initDeckListPanel } from '../deckListPanel.js';
import { initDeckWorkspace } from '../deckWorkspace.js';
import { DeckFileUi } from '../deckFileUi.js';
import { OpenDefaultDeckRules } from '../deckRulesDefaults.js';
import { ImportExportUi } from '../importExportUi.js';
import { ArtPacksUi } from '../artPacksUi.js';
import { InitStudioBundleUi } from '../studioBundleUi.js';
import { PublishUi } from './publishUi.js';
import { InitDeployPane } from './deployPaneMount.js';
import {
    CurrentViews,
    ResolveMissingView,
} from './features/featureViews.js';
import { StudioText } from '../studioText.js';
import {
    KnownFeatures,
    OnFeaturesChanged,
    ResolvedFeatures,
} from './features/featureRegistry.js';
import { StudioSaveFileNames } from '../studioSaveFiles.js';
import { TestDeckInSandbox } from './cardFeatureEdits.js';
import { RenderCardWithLayers } from './cardFace.js';
import { initGalleryZoom } from '../galleryZoom.js';
import { InitCardTemplatesUi } from '../cardTemplatesUi.js';
import { RegisterStudioSaveFile } from '../studioSave.js';
import { InitStudioSaveUi } from '../studioSaveUi.js';
import { InitCardSaveButton } from './cardSaveButton.js';
import {
    CreatePaneActions,
    MountSaveMenu,
} from './paneActionHandlers.js';
import { ApplyWeightsFile, ReadWeightsFile } from './weightSettingsState.js';
import { SaveStudioFiles } from './menuBuilder.js';
import {
    HeldBackCardCount,
    MarkPackCardsSaved,
    PackCardChanges,
    PackRemovedIds,
    SnapshotPackCards,
} from './packCardSave.js';
import { fitCardFace } from '../../../src/ui/components/card.js';
import { DomEvent } from './kit/dom.js';
import { DomSelectors, FillConfigTemplate } from './kit/studioConfig.js';
import { NotifyGallerySelectionChanged } from './gallerySelection.js';
import workspaceInspector from './workspace/config/inspector.json' with { type: 'json' };
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';
import gallery from './workspace/config/galleryConfig.js';
import { RevealPane } from './workspace/hosted/revealPane.js';
import { RecordsOf } from './workspace/kinds/kindRecords.js';
import { RegisterKindStores } from './workspace/kinds/kindStores.js';
import { SectionId } from './workspace/panels/panelsShared.js';
import { CurrentView, SetCurrentView } from './workspace/inspector/inspectorState.js';

// Features are views of the customization pane here, never panes of their own.
const NO_PANE_SHOWN = () => false;
const ALL_DECKS_ID = 'all';
const DECKS_VIEW = 'decks';
const EDITOR_PANEL = 'editor';
const DECK_SELECT_SELECTOR = '#deck-edit-name';
const OPEN_FILTER_DIALOGS_SELECTOR = '#card-filters-modal[open], #item-filters-modal[open]';
const GRID_CARDS_SELECTOR = '#cards-grid .card';
const CARDS_TAB = 'cards';
const ITEMS_TAB = 'items';
const PaneView = Object.freeze({
    design: 'design',
    weights: 'weights',
    decks: 'decks',
    icons: cardIconsViewConfig.paneViewId,
    rules: 'rules',
});
const FieldId = Object.freeze({
    cardName: 'edit-name',
    itemName: 'item-edit-name',
    artTab: 'tab-art',
    weightsTab: 'tab-weights',
    contentTab: 'tab-content',
    openDecks: 'btn-open-decks',
});

// A view that is already shown is left alone, so a redraw does not move the focused row.
function showWorkspaceView(viewId)
{
    if (CurrentView() !== viewId)
    {
        SetCurrentView(viewId);
    }
}

function showTab(tab)
{
    document.querySelector(FillConfigTemplate(DomSelectors.workspaceTab, { tab })).click();
}

function focusDeckSelect()
{
    StudioUi.deckListPanelUi?.element.querySelector(DECK_SELECT_SELECTOR)?.focus();
}

// A deck picked in a filter, or Manage, opens that deck in the Deck lists view.
function onDeckFilterChange({ id, manage })
{
    UpdateFilterCount();
    UpdateItemFilterCount();
    if (!manage && id === ALL_DECKS_ID)
    {
        return;
    }
    const filterDialogs = [...document.querySelectorAll(OPEN_FILTER_DIALOGS_SELECTOR)];
    if (manage)
    {
        for (const dialog of filterDialogs)
        {
            dialog.close();
        }
    }
    if (filterDialogs.length && !manage)
    {
        StudioUi.cardEditorDockUi?.setView(DECKS_VIEW);
    }
    else
    {
        SetCustomizationView(DECKS_VIEW);
    }
    StudioUi.deckListPanelUi?.open(id);
    if (!filterDialogs.length || manage)
    {
        focusDeckSelect();
    }
}

function initToolsDialogs()
{
    RegisterKindStores();
    StudioUi.studioToolsUi = initStudioToolsModals({
        state,
        isLocalServer,
        pushHistory: PushHistory,
        saveDraft: SaveDraft,
        syncAllViews: SyncAllViews,
        renderCardsGrid: RenderCardsGrid,
        renderItemsGrid: RenderItemsGrid,
        onDeckFilterChange,
        toast: Toast,
        normalizeStudioCard: NormalizeStudioCard,
        deriveFaceFromDef: def => WithRebalancePreviewRegistry(() =>
            CardDefToFace(Clone(def), state.scoring)),
        renderRebalancePreview: RenderRebalancePreview,
        prepareRebalanceCommit: PrepareRebalanceCommit,
        getFilteredCards: GetFilteredCards,
        getFilteredItems: GetFilteredItems,
        studioCardOverrides,
        prepareSubclassEdit: PrepareCardEdit,
        selectCard: SelectStudioCard,
        selectItem: SelectStudioItem,
        classRecords: () => RecordsOf(gallery.kinds.class),
        stanceChoices: CardStanceChoices,
        stanceTagMap: CardStanceTagMap,
        refreshRebalanceStances: PopulateRebalanceStanceOptions,
        importBundleText: text => StudioUi.bundleUi.ImportText(text),
    });
}

function initBundleUi()
{
    StudioUi.bundleUi = InitStudioBundleUi({
        state,
        pushHistory: PushHistory,
        saveDraft: SaveDraft,
        syncAllViews: SyncAllViews,
        toast: Toast,
        normalizeStudioCard: NormalizeStudioCard,
        studioCardOverrides,
        afterImport: () => StudioUi.studioToolsUi.populateDeckAndClassDropdowns(),
    });
}

function initSubclassCatalog()
{
    StudioUi.subclassCatalogUi = initSubclassCatalogUi({
        state,
        isLocalServer,
        pushHistory: PushHistory,
        saveDraft: SaveDraft,
        syncAllViews: SyncAllViews,
        toast: Toast,
        normalizeStudioCard: NormalizeStudioCard,
        studioCardOverrides,
        selectCard: SelectStudioCard,
    });
}

function initCardSelection()
{
    StudioUi.cardSelectionUi = initCardSelectionUi({
        state,
        pushHistory: PushHistory,
        saveDraft: SaveDraft,
        syncAllViews: SyncAllViews,
        toast: Toast,
        getFilteredCards: GetFilteredCards,
        normalizeStudioCard: NormalizeStudioCard,
        prepareSubclassEdit: PrepareCardEdit,
        applyAutoNames: AutoNameSelectedCards,
        openBalanceSelection: ids => StudioUi.studioToolsUi.openBalanceSelection(ids),
        onCardsRemoved: ids =>
        {
            for (const id of ids)
            {
                studioCardOverrides.delete(id);
                studioCardOverrides.delete(`${LIVE_ID_PREFIX}${id}`);
            }
        },
        onSelectionChange: () =>
        {
            StudioUi.deckListPanelUi?.refresh();
            NotifyGallerySelectionChanged();
            RefreshCommandStates();
        },
    });
}

// Set when Properties was opened from a deck row, so Back to deck can return to it.
let deckReturn = null;

function moreProperties(cardId)
{
    deckReturn = {
        deckId: StudioUi.deckListPanelUi.viewState().deckId,
        cardId,
    };
    StudioUi.cardEditorDockUi.showProperties();
}

function backToDeck()
{
    const target = deckReturn;
    deckReturn = null;
    if (!target)
    {
        return;
    }
    StudioUi.cardEditorDockUi.setView(DECKS_VIEW);
    StudioUi.deckListPanelUi.open(target.deckId);
    StudioUi.deckListPanelUi.expand(target.cardId);
}

// The card block lives in a deck row only while the Decks view shows; Properties keeps it.
function hostCardBlock(node)
{
    const dock = StudioUi.cardEditorDockUi;
    const onDecks = dock?.getView() === DECKS_VIEW;
    dock?.setEntityHost(onDecks
        ? node
        : null);
}

function refreshDeckViewState()
{
    StudioUi.deckWorkspaceUi?.refresh();
    StudioUi.deckFileUi?.refresh();
    SaveWorkingContext();
}

// Decks differ from the open project's saved decks, or the game file's for the game project.
function decksUnsaved()
{
    const session = StudioUi.projectSession;
    if (session)
    {
        return session.HasUnsavedDecks();
    }
    return Boolean(StudioUi.studioSaveUi?.hasUnsavedFile(StudioSaveFileNames.Decks));
}

function initDeckWorkspaceUi()
{
    StudioUi.deckWorkspaceUi = initDeckWorkspace({
        state,
        pushHistory: PushHistory,
        saveDraft: SaveDraft,
        syncAllViews: SyncAllViews,
        toast: Toast,
        getView: () => StudioUi.cardEditorDockUi?.getView(),
        getGallery: () => StudioUi.activeGallery,
        getPanelElement: () => StudioUi.deckListPanelUi.element,
        selectedCardIds: () => StudioUi.cardSelectionUi.selectedIds(),
        isDecksUnsaved: decksUnsaved,
        save: SaveStudioFiles,
        testDeck: TestDeckInSandbox,
        activeDeckId: () => StudioUi.deckListPanelUi?.viewState().deckId,
        openDeck: deckId => StudioUi.deckListPanelUi?.open(deckId),
        onViewStateChange: SaveWorkingContext,
        newDeck: () => StudioUi.deckFileUi?.OpenNew(),
        openDefaultRules: () => StudioUi.deckListPanelUi?.openDefaultRules(),
    });
}

function initDeckFileUi()
{
    StudioUi.deckFileUi = new DeckFileUi({
        state,
        workspace: StudioUi.deckWorkspaceUi,
        selectedCardIds: () => StudioUi.cardSelectionUi.selectedIds(),
        activeDeckId: () => StudioUi.deckListPanelUi?.viewState().deckId,
        showDecksView: () => SetCustomizationView(DECKS_VIEW),
        save: SaveStudioFiles,
        isDecksUnsaved: decksUnsaved,
        scoreCard: ScoreCardEntry,
        toast: Toast,
        notify: message => StudioUi.projectUi.Notify(message),
    });
    StudioUi.deckFileUi.refresh();
}

function initDeckLists()
{
    StudioUi.deckListPanelUi = initDeckListPanel({
        state,
        pushHistory: PushHistory,
        saveDraft: SaveDraft,
        syncAllViews: SyncAllViews,
        toast: Toast,
        renderCardThumb: (card, container) => RenderCardWithLayers(
            card,
            container,
            ScoreCardEntry(card),
        ),
        mutateDeck: (deckId, change) => StudioUi.deckWorkspaceUi.mutateDeck(deckId, change),
        adjustCost: AdjustStaminaCost,
        setRarity: SetCardsRarity,
        applyAutoNames: AutoNameSelectedCards,
        hostEntity: hostCardBlock,
        getContext: () => StudioUi.activeGallery,
        selectedItemKeys: () => state.selectedItemKey
            ? [state.selectedItemKey]
            : [],
        selectionIds: () => StudioUi.cardSelectionUi.selectedIds(),
        selectCards: (ids, options) => StudioUi.cardSelectionUi.select(ids, options),
        selectCard: id =>
        {
            showTab(CARDS_TAB);
            SelectStudioCard(id);
        },
        selectItem: key =>
        {
            showTab(ITEMS_TAB);
            SelectStudioItem(key);
        },
        openDeckManager: () => RevealPane(SectionId(gallery.kinds.deck)),
        openDefaultRules: options => OpenDefaultDeckRules({
            ...options,
            toast: Toast,
            changed: SyncAllViews,
        }),
        onViewStateChange: refreshDeckViewState,
        onOpen: () =>
        {
            if (IsWorkspaceOn())
            {
                showWorkspaceView(DECKS_VIEW);
                return;
            }
            StudioUi.cardEditorDockUi?.setView(DECKS_VIEW);
            StudioUi.cardEditorDockUi?.setPanel?.(EDITOR_PANEL);
        },
        onRowSelect: () =>
        {
            if (IsWorkspaceOn())
            {
                showWorkspaceView(workspaceInspector.views.default);
                return;
            }
            StudioUi.cardEditorDockUi?.showProperties();
        },
    });
}

function focusAndSelect(input)
{
    input?.focus();
    input?.select();
}

function renderPaneView(view)
{
    if (view === PaneView.design || view === PaneView.weights)
    {
        deckReturn = null;
    }
    refreshDeckViewState();
    if (view === PaneView.design)
    {
        RenderArtTab();
    }
    else if (view === PaneView.weights)
    {
        RenderWeights();
    }
    else if (view === PaneView.rules)
    {
        OpenGameRules();
    }
    else if (view === PaneView.decks)
    {
        StudioUi.deckListPanelUi?.refresh();
        StudioUi.deckListPanelUi?.rehost();
    }
    else if (view === PaneView.icons)
    {
        StudioUi.cardIconsUi?.Show();
    }
    else if (view === PLAY_VIEW_ID)
    {
        EnsurePlayViewLoaded();
    }
}

function initEditorDock()
{
    OnFeaturesChanged(() => StudioUi.cardEditorDockUi?.syncViews());
    StudioUi.cardIconsUi = new CardIconsView();
    StudioUi.cardEditorDockUi = initCardEditorDock({
        state,
        selectCard: SelectStudioCard,
        getCardActions: CardMenuActions,
        renderPaneActions: CreatePaneActions(),
        featureViews: () => CurrentViews(ResolvedFeatures(), NO_PANE_SHOWN, StudioText),
        resolveView: viewId => ResolveMissingView(viewId, {
            known: KnownFeatures(),
            resolved: ResolvedFeatures(),
            revealPane: NO_PANE_SHOWN,
            notify: Toast,
            text: StudioText,
        }),
        narrowQuery: NARROW_LAYOUT_QUERY,
        renameCard: () =>
        {
            const input = document.getElementById(FieldId.cardName);
            input.focus();
            input.select();
        },
        balanceCard: id => StudioUi.studioToolsUi.openBalanceSelection([id]),
        selectItem: SelectStudioItem,
        getSelectedItemId: () => state.selectedItemKey,
        getSelectedItemName: key => state.items.find(item => item.key === key)?.name,
        renameItem: () => focusAndSelect(document.getElementById(FieldId.itemName)),
        balanceItem: key => StudioUi.studioToolsUi.openBalanceItems([key]),
        viewFactories: {
            deckList: () => StudioUi.deckListPanelUi?.element,
            cardIcons: () => StudioUi.cardIconsUi?.element,
        },
        renderContextFields: RenderContextFields,
        isHiddenByFilters: IsHiddenByFilters,
        clearFilters: ClearGalleryFilters,
        // A context change from inside the dock moves the gallery with it.
        onContextChange: kind => ShowGallery(kind),
        onViewChange: renderPaneView,
        onMoreProperties: moreProperties,
        onBackToDeck: backToDeck,
        getDeckReturn: () => deckReturn,
    });
}

function wireDeckButtons()
{
    document.getElementById(FieldId.openDecks).addEventListener(DomEvent.Click, () =>
    {
        SetCustomizationView(DECKS_VIEW);
        StudioUi.deckListPanelUi?.refresh();
    });
}

function fitGalleryCards()
{
    requestAnimationFrame(() =>
    {
        document.querySelectorAll(GRID_CARDS_SELECTOR).forEach(element => fitCardFace(element));
    });
}

/** File > Save: the Studio save files and the draft they reconcile with. */
export function InitSaveUi()
{
    StudioUi.studioSaveUi = InitStudioSaveUi({
        state,
        packCardChanges: PackCardChanges,
        packRemovedIds: PackRemovedIds,
        heldBackCardCount: HeldBackCardCount,
        snapshotPackCards: SnapshotPackCards,
        markPackCardsSaved: MarkPackCardsSaved,
        isLocalServer,
        isTextEntry: IsTextEntry,
        flushDraft: FlushDraft,
        writeDraftNow: WriteDraftNow,
        storeDraft: StoreDraft,
        refreshDirtyStatus: RefreshDirtyStatus,
        toast: Toast,
        download: downloadJsonFile,
        clone: Clone,
        weights: {
            read: ReadWeightsFile,
            apply: ApplyWeightsFile,
        },
    });
}

/** Gallery zoom, the tools dialogs, subclass lists, card selection, deck lists and the dock. */
export function InitToolUis()
{
    initGalleryZoom({ onCardsResize: fitGalleryCards });
    initToolsDialogs();
    initBundleUi();
    initSubclassCatalog();
    initCardSelection();
    initDeckLists();
    initDeckWorkspaceUi();
    initDeckFileUi();
    StudioUi.importExportUi = new ImportExportUi({ projectUi: () => StudioUi.projectUi });
    StudioUi.artPacksUi = new ArtPacksUi({ toast: Toast });
    StudioUi.publishUi = new PublishUi({ toast: Toast });
    initEditorDock();
    StudioUi.deployPaneUi = InitDeployPane();
    StudioUi.cardSaveButtonUi = InitCardSaveButton({ save: SaveStudioFiles });
    MountSaveMenu(StudioUi.cardSaveButtonUi?.menuHost);
    wireDeckButtons();
}

/** Card templates join File > Save before the saved files load, so the draft restores over them. */
export function InitTemplatesUi()
{
    StudioUi.cardTemplatesUi = InitCardTemplatesUi({
        state,
        checkCard: TemplateCardProblem,
        pushHistory: PushHistory,
        saveDraft: SaveDraft,
        toast: Toast,
        artLayerIdsFor: def => MatchingCustomLayers(def).map(layer => layer.id),
        artLayers: () => state.artLayers.layers || [],
        createBlankCard: CreateBlankCard,
        createCardFromTemplate: CreateCardFromTemplate,
        downloadJsonFile,
    });
    RegisterStudioSaveFile(StudioUi.cardTemplatesUi.saveFile);
}
