// Rebuilds every Score Studio view after the edited content changes as a whole.
import { state, StudioUi } from './studioState.js';
import { activeEntities, RenderCardsGrid } from './cardGallery.js';
import { PopulateCardOptions, PopulateRankFilter } from './galleryView.js';
import { PopulateAddFeatureDropdown, RenderInspector } from './inspector.js';
import { RenderArtTab } from './artTab.js';
import { RenderSandbox } from './sandbox.js';
import { RenderItemInspector, RenderItemsGrid } from './itemsGallery.js';
import { RenderWeights } from './weightsPanel.js';
import { PopulateRebalanceStatusOptions } from './rebalancePreview.js';

export function SyncAllViews()
{
    // Content changed: keep a still-valid active entity, clear a removed one.
    activeEntities.reconcile();
    PopulateRebalanceStatusOptions();
    PopulateRankFilter();
    PopulateCardOptions();
    PopulateAddFeatureDropdown();
    RenderCardsGrid();
    RenderInspector();
    RenderItemsGrid();
    RenderItemInspector();
    RenderWeights();
    RenderArtTab();
    StudioUi.subclassCatalogUi?.refresh();
    StudioUi.deckListPanelUi?.refresh();
    StudioUi.cardTemplatesUi?.refresh();
    // The sandbox hand's rank badges follow undo, redo, slot loads, imports and Revert too.
    if (state.sandbox.combat)
    {
        RenderSandbox();
    }
}
