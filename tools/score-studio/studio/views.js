// Rebuilds every Score Studio view after the edited content changes as a whole.
import { EmitStudioEvent, StudioEventNames } from './studioEvents.js';
import { state, StudioUi } from './studioState.js';
import { activeEntities, RenderCardsGrid } from './cardGallery.js';
import { PopulateCardOptions, PopulateRankFilter } from './galleryView.js';
import { RenderInspector } from './inspector.js';
import { PopulateAddFeatureDropdown } from './addFeatureList.js';
import { RenderArtTab } from './artTab.js';
import { RenderSandbox } from './sandbox.js';
import { AddProjectOwnedItems } from './projectOwnedItemsApply.js';
import { RenderItemsGrid } from './itemsGallery.js';
import { RenderItemInspector } from './itemInspector.js';
import { RenderWeights } from './weightsPanel.js';
import {
    PopulateRebalanceEffectOptions,
    PopulateRebalanceStanceOptions,
    PopulateRebalanceStatusOptions,
} from './rebalancePreview.js';
import { DomSelectors, FillConfigTemplate } from './kit/studioConfig.js';
import { RefreshGalleryToolbars } from './galleryToolbar.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';
import { SetCurrentView } from './workspace/inspector/inspectorState.js';
import { RevealPane } from './workspace/hosted/revealPane.js';
import panelsRender from './workspace/config/panelsRender.json' with { type: 'json' };

const EDITOR_PANEL = 'editor';
const SYNC_RENDER = Object.freeze({ sync: true });

/** Shows a customization pane view beside the active gallery, opening the pane when undocked. */
export function SetCustomizationView(view)
{
    if (IsWorkspaceOn())
    {
        // The workspace shows the view in the Inspector, brought on screen; the old pane is hidden.
        SetCurrentView(view);
        RevealPane(panelsRender.propsId);
        return;
    }
    const galleryTab = FillConfigTemplate(
        DomSelectors.workspaceTab,
        { tab: StudioUi.activeGallery },
    );
    document.querySelector(galleryTab).click();
    StudioUi.cardEditorDockUi?.setView(view);
    // On narrow screens the pane is a panel of its own: show it, or the chosen view stays hidden.
    StudioUi.cardEditorDockUi?.setPanel?.(EDITOR_PANEL);
    if (StudioUi.cardEditorDockUi && !StudioUi.cardEditorDockUi.isDocked())
    {
        StudioUi.cardEditorDockUi.open?.();
    }
}

export function SyncAllViews()
{
    // Content changed: keep a still-valid active entity, clear a removed one.
    AddProjectOwnedItems();
    activeEntities.reconcile();
    PopulateRebalanceEffectOptions();
    PopulateRebalanceStatusOptions();
    PopulateRebalanceStanceOptions();
    StudioUi.studioToolsUi?.populateDeckAndClassDropdowns?.();
    StudioUi.refreshGenerateDialog?.();
    PopulateRankFilter();
    PopulateCardOptions();
    PopulateAddFeatureDropdown();
    RenderCardsGrid();
    RenderInspector(SYNC_RENDER);
    RenderItemsGrid();
    RenderItemInspector(SYNC_RENDER);
    RenderWeights();
    RenderArtTab();
    StudioUi.subclassCatalogUi?.refresh();
    StudioUi.deckListPanelUi?.refresh();
    StudioUi.deckWorkspaceUi?.refresh();
    StudioUi.deckFileUi?.refresh();
    RefreshGalleryToolbars();
    StudioUi.deployPaneUi?.refresh();
    StudioUi.cardTemplatesUi?.refresh();
    // The sandbox hand's rank badges follow undo, redo, slot loads, imports and Revert too.
    if (state.sandbox.combat)
    {
        RenderSandbox();
    }
    EmitStudioEvent(StudioEventNames.content);
}
