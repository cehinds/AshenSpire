// The card gallery: the tiles and their captions, and the card filters.
// It also holds the setters that make a card or item the active one.
import { RankName } from '../../../src/model/combatPower.js';
import { NotifyGalleryRendered } from './gallerySelection.js';
import { filterMembership } from '../deckCatalog.js';
import { createAddCardTile } from '../addCardTile.js';
import {
    GalleryKind,
    TileIdAttribute,
    TileIdDatasetKey,
    PerGallery,
    DataAttributePrefix,
    CreateActiveEntities,
    WriteWorkingContext,
    CaptureTileFocus,
    RestoreTileFocus,
} from '../workingContext.js';
import { state, StudioUi } from './studioState.js';
import {
    Capitalise,
    EscapeHtml,
} from './studioCore.js';
import { GalleryClassName } from './galleryClasses.js';
import {
    BuildGalleryCaption,
    BuildGalleryTile,
    GalleryMetaText,
} from './galleryTile.js';
import { LOADING_SHOT_MODE, SetCardsLoading, TrackCardsArtLoading } from './loadingUi.js';
import { HasStaleText, STALE_TEXT_CHIP } from './cardText.js';
import { ScoreCardEntry, ActForRank } from './cardModel.js';
import { RankShift, RankShiftOf, RenderCardWithLayers } from './cardFace.js';
import { FILTER_ALL, GalleryGrid } from './galleryView.js';
import { RenderInspector } from './inspector.js';
import { editBursts } from './cardEdit.js';
import { RenderItemCardPreview, RenderItemsGrid } from './itemsGallery.js';
import { RenderItemInspector } from './itemInspector.js';
import { RenderArtTab } from './artTab.js';
import { IsNarrowLayout } from './studioEnv.js';
import { OpenInspectorSheet } from './inspectorSheet.js';
import {
    GalleryFilters,
    ResetGalleryFilters,
    UpdateFilterCount,
    UpdateItemFilterCount,
} from './filterPanel.js';
import { StudioText } from '../studioText.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';
import { RequestGalleryRedraw } from './workspace/gallery/galleryRedraw.js';
import { DomEvent, KeyName } from './kit/dom.js';
import { DomIds } from './kit/studioConfig.js';
import { DecorateTile, SyncTileChecks } from './kit/tileActions.js';
import {
    GalleryTileClass,
    GalleryTileSelector,
    RevealActiveTile,
    SELECTED_TILE_CLASS,
    SelectStudioCard,
    SelectStudioItem,
    consumeReveal,
} from './galleryActive.js';
export { SelectStudioCard, SelectStudioItem, RevealActiveTile };
export { ComputeShiftCount, UpdateCardTileInPlace, GetFilteredCards };
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import {
    MatchesToolbar,
    SortRows,
    ToolbarViewFor,
} from './galleryToolbarModel.js';

import {
    CARD_TILE_KIND,
    ComputeShiftCount,
    TileText,
    UpdateCardTileInPlace,
    cardTile,
} from './cardGalleryTiles.js';
import {
    GetFilteredCards,
} from './cardGalleryFilters.js';

export const GallerySearchId = Object.freeze({
    [GalleryKind.Cards]: 'card-search',
    [GalleryKind.Items]: 'item-filter-search',
});
const ITEM_INSPECT_LEVEL = 'inspect';
export const NEW_DRAFT_CLASS = 'is-new-draft';
const SINGLE_VIEW_CLASS = 'is-single';
const SINGLE_VIEW_MODE = 'single';
export const HIDDEN_CLASS = 'hidden';
const CARDS_GRID_ID = DomIds.cardsGrid;
const NEW_CARD_BUTTON_ID = 'btn-new-card';
export const SHIFT_COUNT_BADGE_ID = 'shift-count-badge';
export const WEIGHTS_IMPACT_SUMMARY_ID = 'weights-impact-summary';
export const COLORLESS_CLASS = 'colorless';
const LOADING_SHOT_LOADING = 'loading';
const ACTIVE_CLASS = 'is-active';
const VIEW_MODE_BUTTON_IDS = Object.freeze({
    grid: 'view-grid',
    single: 'view-single',
});
const CARD_SORT_ACCESSORS = Object.freeze({
    idOf: card => card.id,
    nameOf: card => card.name,
    classOf: card => card.class,
});

// Each gallery's ids in displayed order, as of its last render.
export const displayedIds = PerGallery(null);

// The tile caption: name, then "Class · Type · CP n", then the rank shift and stale-text marks.
function finishCardsGridLoading(grid)
{
    StudioUi.cardSelectionUi?.refresh();
    StudioUi.cardEditorDockUi?.refresh();
    if (LOADING_SHOT_MODE !== LOADING_SHOT_LOADING)
    {
        SetCardsLoading(false);
        TrackCardsArtLoading(grid);
    }
    ComputeShiftCount();
}

export function RenderCardsGrid()
{
    if (IsWorkspaceOn())
    {
        RequestGalleryRedraw();
        return;
    }
    const grid = document.getElementById(CARDS_GRID_ID);
    grid.classList.toggle(SINGLE_VIEW_CLASS, state.viewMode === SINGLE_VIEW_MODE);
    const filtered = SortRows(
        ToolbarViewFor(GalleryKind.Cards),
        GetFilteredCards(),
        CARD_SORT_ACCESSORS,
        state.galleryOrder?.cards,
    );
    const galleryView = BeginGalleryRender(
        GalleryKind.Cards,
        grid,
        filtered.map(def => def.id),
    );
    grid.innerHTML = '';
    const addTile = createAddCardTile({
        onAdd: () => document.getElementById(NEW_CARD_BUTTON_ID).click(),
    });
    grid.appendChild(addTile);
    for (const def of filtered)
    {
        grid.appendChild(cardTile(def));
    }
    finishCardsGridLoading(grid);
    SyncTileChecks(grid, CARD_TILE_KIND);
    FinishGalleryRender(
        GalleryKind.Cards,
        grid,
        galleryView,
    );
}

/** The card search text and each card filter's value, as the toolbar shows them now. */
export function ReadCardViewState()
{
    const search = document.getElementById(GallerySearchId[GalleryKind.Cards]);
    const cardFilters = {};
    for (const id of GalleryFilters[GalleryKind.Cards].selectIds)
    {
        cardFilters[id] = document.getElementById(id).value;
    }
    return {
        cardSearch: search.value,
        cardFilters,
    };
}

function hasOption(select, value)
{
    return [...select.options].some(option => option.value === value);
}

/** Puts a stored search and filters back; a filter value that is gone stays at its default. */
export function RestoreCardViewState({ cardSearch, cardFilters })
{
    document.getElementById(GallerySearchId[GalleryKind.Cards]).value = cardSearch;
    for (const id of GalleryFilters[GalleryKind.Cards].selectIds)
    {
        const select = document.getElementById(id);
        const stored = cardFilters?.[id];
        if (hasOption(select, stored))
        {
            select.value = stored;
        }
    }
    UpdateFilterCount();
    RenderCardsGrid();
}

// View state for reload, under its own key. Writes start once boot has restored it.
export function SaveWorkingContext()
{
    if (!StudioUi.workingContextReady)
    {
        return;
    }
    const deckView = StudioUi.deckListPanelUi?.viewState?.();
    WriteWorkingContext(localStorage, {
        gallery: StudioUi.activeGallery,
        cardId: state.selectedCardId,
        itemKey: state.selectedItemKey,
        deckId: deckView?.deckId,
        deckSearch: deckView?.search,
        deckCardId: deckView?.expandedCardId,
        ...ReadCardViewState(),
    });
}

// SelectStudioCard and SelectStudioItem are the only writers of the active card and item.
// A missing id gives the empty state, never the first card.
export const activeEntities = CreateActiveEntities({
    state,
    onChange: () =>
    {
        editBursts.endAll();
        SaveWorkingContext();
        StudioUi.deckListPanelUi?.refresh();
    },
});

export function IsHiddenByFilters(kind, id)
{
    const displayed = displayedIds[kind];
    if (!id || !Array.isArray(displayed))
    {
        return false;
    }
    return !displayed.includes(id);
}

// An item's picker label: its kind in brackets, then its name.
function itemOptionLabel(item)
{
    const kindLabel = item.kind[0].toUpperCase() + item.kind.slice(1);
    return StudioText(TileText.itemOption, {
        kind: kindLabel,
        name: item.name || item.id,
    });
}

// Each gallery's own renderers, wrapped so nothing reads them at import time.
export const GalleryView = Object.freeze({
    [GalleryKind.Cards]: Object.freeze({
        renderGrid: () => RenderCardsGrid(),
        renderInspector: () => RenderInspector(),
        renderPreview: (card, host) => RenderCardWithLayers(card, host),
        optionLabel: card => card.name || card.id,
        updateFilterCount: () => UpdateFilterCount(),
    }),
    [GalleryKind.Items]: Object.freeze({
        renderGrid: () => RenderItemsGrid(),
        renderInspector: () => RenderItemInspector(),
        renderPreview: (item, host) =>
            RenderItemCardPreview(
                item,
                host,
                ITEM_INSPECT_LEVEL,
            ),
        optionLabel: itemOptionLabel,
        updateFilterCount: () => UpdateItemFilterCount(),
    }),
});

export function ClearGalleryFilters(kind)
{
    ResetGalleryFilters(kind);
    GalleryView[kind].renderGrid();
}

// The rebuild destroys the tiles, so keep focus and scroll.
export function BeginGalleryRender(
    kind,
    grid,
    ids,
)
{
    displayedIds[kind] = ids;
    return {
        focused: CaptureTileFocus(grid, TileIdAttribute[kind]),
        scrollTop: grid.scrollTop,
    };
}

export function FinishGalleryRender(
    kind,
    grid,
    { focused, scrollTop },
)
{
    if (grid.scrollTop !== scrollTop)
    {
        grid.scrollTop = scrollTop;
    }
    RestoreTileFocus(
        grid,
        TileIdAttribute[kind],
        focused,
        document.getElementById(GallerySearchId[kind]),
    );
    consumeReveal(kind);
    NotifyGalleryRendered();
}

function showViewMode(mode)
{
    state.viewMode = mode;
    document.getElementById(VIEW_MODE_BUTTON_IDS[mode]).classList.add(ACTIVE_CLASS);
    for (const [otherMode, buttonId] of Object.entries(VIEW_MODE_BUTTON_IDS))
    {
        if (otherMode !== mode)
        {
            document.getElementById(buttonId).classList.remove(ACTIVE_CLASS);
        }
    }
    RenderCardsGrid();
}

// The search box filters as you type, selects on change (one render each), and the view toggle.
export function Wire()
{
    const search = document.getElementById(GallerySearchId[GalleryKind.Cards]);
    search.addEventListener(DomEvent.Input, () =>
    {
        RenderCardsGrid();
        SaveWorkingContext();
    });
    for (const id of GalleryFilters[GalleryKind.Cards].selectIds)
    {
        document.getElementById(id).addEventListener(DomEvent.Change, SaveWorkingContext);
    }
    for (const id of GalleryFilters[GalleryKind.Cards].changeIds)
    {
        document.getElementById(id).addEventListener(DomEvent.Change, () =>
        {
            UpdateFilterCount();
            RenderCardsGrid();
        });
    }
    for (const [mode, buttonId] of Object.entries(VIEW_MODE_BUTTON_IDS))
    {
        const viewModeButton = document.getElementById(buttonId);
        viewModeButton.addEventListener(DomEvent.Click, () => showViewMode(mode));
    }
}
