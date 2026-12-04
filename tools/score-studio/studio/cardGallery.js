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
import { DomEvent, KeyName } from './kit/dom.js';
import { DomIds } from './kit/studioConfig.js';
import { DecorateTile, SyncTileChecks } from './kit/tileActions.js';
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import {
    MatchesToolbar,
    SortRows,
    ToolbarViewFor,
} from './galleryToolbarModel.js';

export const GallerySearchId = Object.freeze({
    [GalleryKind.Cards]: 'card-search',
    [GalleryKind.Items]: 'item-filter-search',
});
const GalleryTileClass = Object.freeze({
    [GalleryKind.Cards]: 'studio-card-tile',
    [GalleryKind.Items]: 'item-grid-tile',
});
const ITEM_INSPECT_LEVEL = 'inspect';
const SELECTED_TILE_CLASS = 'is-selected';
const NEW_DRAFT_CLASS = 'is-new-draft';
const SINGLE_VIEW_CLASS = 'is-single';
const SINGLE_VIEW_MODE = 'single';
const HIDDEN_CLASS = 'hidden';
const SECTIONS_SELECTOR = '.gal-sections';
const REVEAL_SCROLL_OPTIONS = Object.freeze({ block: 'nearest' });
const CARDS_GRID_ID = DomIds.cardsGrid;
const NEW_CARD_BUTTON_ID = 'btn-new-card';
const SHIFT_COUNT_BADGE_ID = 'shift-count-badge';
const WEIGHTS_IMPACT_SUMMARY_ID = 'weights-impact-summary';
const CardFilterId = Object.freeze({
    type: 'filter-type',
    class: 'filter-class',
    rank: 'filter-rank',
    shift: 'filter-shift',
    deck: 'filter-deck',
});
const SHIFTED_FILTER = 'shifted';
const DECK_MEMBERSHIP_CARDS = 'cards';
const COLORLESS_CLASS = 'colorless';
const LOADING_SHOT_LOADING = 'loading';
const ACTIVE_CLASS = 'is-active';
const VIEW_MODE_BUTTON_IDS = Object.freeze({
    grid: 'view-grid',
    single: 'view-single',
});
const TileText = Object.freeze({
    shiftUp: 'gallery.tiles.shiftUp',
    shiftDown: 'gallery.tiles.shiftDown',
    cp: 'gallery.tiles.cp',
    overriddenMark: 'gallery.tiles.overriddenMark',
    rankAct: 'gallery.tiles.rankAct',
    itemOption: 'gallery.tiles.itemOption',
    classless: 'gallery.toolbar.classless',
    shiftedSome: 'gallery.shift.some',
    shiftedNone: 'gallery.shift.none',
});
const TileClass = Object.freeze({
    shiftUp: 'shift-up',
    shiftDown: 'shift-down',
    metaSelector: '.gal-meta',
    insertAtEnd: 'beforeend',
    stage: 'studio-card-stage',
    meta: 'studio-card-meta',
});
const TILE_TAG = 'div';
const CARD_TILE_KIND = toolbarConfig.tileKinds.card;
const CARD_SORT_ACCESSORS = Object.freeze({
    idOf: card => card.id,
    nameOf: card => card.name,
    classOf: card => card.class,
});
const SELECT_KEYS = new Set([
    KeyName.Enter,
    KeyName.Space,
]);

// Each gallery's ids in displayed order, as of its last render.
export const displayedIds = PerGallery(null);
const pendingReveal = new Set();

function shiftedRankCount()
{
    let shifted = 0;
    for (const card of state.cards)
    {
        const now = ScoreCardEntry(card).rank;
        const base = state.baselineRanks[card.id];
        if (base !== undefined && now !== base)
        {
            shifted++;
        }
    }
    return shifted;
}

export function ComputeShiftCount()
{
    const shifted = shiftedRankCount();
    const badge = document.getElementById(SHIFT_COUNT_BADGE_ID);
    badge.textContent = String(shifted);
    badge.classList.toggle(HIDDEN_CLASS, shifted === 0);
    const summary = document.getElementById(WEIGHTS_IMPACT_SUMMARY_ID);
    if (summary)
    {
        summary.textContent = shifted
            ? StudioText(TileText.shiftedSome, { count: shifted })
            : StudioText(TileText.shiftedNone);
    }
    return shifted;
}

function shiftHtmlFor(def, sc)
{
    const baseRank = state.baselineRanks[def.id];
    const shift = RankShiftOf(sc.rank, baseRank);
    if (shift === RankShift.same)
    {
        return '';
    }
    const rose = shift === RankShift.up;
    const shiftClass = rose
        ? TileClass.shiftUp
        : TileClass.shiftDown;
    const textKey = rose
        ? TileText.shiftUp
        : TileText.shiftDown;
    const text = StudioText(textKey, {
        from: baseRank,
        to: sc.rank,
    });
    return `<span class="${shiftClass}">${EscapeHtml(text)}</span>`;
}

function decorateCardTile(tile, def)
{
    DecorateTile(
        tile,
        {
            kind: CARD_TILE_KIND,
            id: def.id,
            name: def.name,
        },
    );
    StudioUi.cardSelectionUi?.decorateTile(tile, def);
    StudioUi.cardEditorDockUi?.decorateTile(tile, def);
    StudioUi.deckWorkspaceUi?.decorateTile(tile, def);
}

export function UpdateCardTileInPlace(cardId)
{
    const tile = document.querySelector(galleryTileSelector(GalleryKind.Cards, cardId));
    const def = state.cards.find(card => card.id === cardId);
    if (!tile || !def)
    {
        return;
    }
    const sc = ScoreCardEntry(def);
    RenderCardWithLayers(
        def,
        tile.querySelector(`.${TileClass.stage}`),
        sc,
    );
    tile.querySelector(`.${TileClass.meta}`).replaceChildren(cardCaption(def, sc));
    tile.title = cardTileTitle(sc);
    tile.classList.toggle(NEW_DRAFT_CLASS, Boolean(def._newDraft));
    decorateCardTile(tile, def);
    StudioUi.deckListPanelUi?.refresh();
}

function cardClassText(def)
{
    const classId = def.class;
    return classId && classId !== COLORLESS_CLASS
        ? GalleryClassName(classId)
        : StudioText(TileText.classless);
}

function cardMetaText(def, sc)
{
    const mark = sc.overridden
        ? StudioText(TileText.overriddenMark)
        : '';
    return GalleryMetaText([
        cardClassText(def),
        Capitalise(def.type || ''),
        StudioText(
            TileText.cp,
            {
                cp: sc.cp,
                mark,
            },
        ),
    ]);
}

// The tile caption: name, then "Class · Type · CP n", then the rank shift and stale-text marks.
function cardCaption(def, sc)
{
    const caption = BuildGalleryCaption(def.name, cardMetaText(def, sc));
    const meta = caption.querySelector(TileClass.metaSelector);
    const staleChip = HasStaleText(def)
        ? STALE_TEXT_CHIP
        : '';
    meta.insertAdjacentHTML(
        TileClass.insertAtEnd,
        shiftHtmlFor(def, sc) + staleChip,
    );
    return caption;
}

function cardTileTitle(sc)
{
    return StudioText(
        TileText.rankAct,
        {
            rank: RankName(sc.rank),
            act: ActForRank(sc.rank),
        },
    );
}

function filterValue(id)
{
    return document.getElementById(id).value;
}

function readCardFilters()
{
    return {
        query: document.getElementById(GallerySearchId[GalleryKind.Cards]).value.trim()
            .toLowerCase(),
        type: filterValue(CardFilterId.type),
        cardClass: filterValue(CardFilterId.class),
        rank: filterValue(CardFilterId.rank),
        shift: filterValue(CardFilterId.shift),
        deck: document.getElementById(CardFilterId.deck)?.value || FILTER_ALL,
    };
}

function cardSearchText(card)
{
    const tags = (card.tags || []).join(' ');
    const keywords = (card.keywords || []).join(' ');
    return `${card.name} ${card.id} ${card.type} ${tags} ${keywords}`.toLowerCase();
}

function cardPassesFilters(
    card,
    filters,
    deckSet,
)
{
    const sc = ScoreCardEntry(card);
    if (deckSet && !deckSet.has(card.id))
    {
        return false;
    }
    const toolbarRow = {
        classId: card.class,
        kind: card.type,
    };
    if (!MatchesToolbar(ToolbarViewFor(GalleryKind.Cards), toolbarRow))
    {
        return false;
    }
    if (filters.type !== FILTER_ALL && card.type !== filters.type)
    {
        return false;
    }
    if (filters.cardClass !== FILTER_ALL && (card.class || COLORLESS_CLASS) !== filters.cardClass)
    {
        return false;
    }
    if (filters.rank !== FILTER_ALL && String(sc.rank) !== filters.rank)
    {
        return false;
    }
    if (filters.shift === SHIFTED_FILTER && sc.rank === state.baselineRanks[card.id])
    {
        return false;
    }
    return !filters.query || cardSearchText(card).includes(filters.query);
}

export function GetFilteredCards()
{
    const filters = readCardFilters();
    const deckSet = filterMembership(
        state,
        filters.deck,
        DECK_MEMBERSHIP_CARDS,
    );
    return state.cards.filter(card =>
        cardPassesFilters(
            card,
            filters,
            deckSet,
        )
    );
}

function cardTileClassName(def)
{
    const classes = [GalleryTileClass[GalleryKind.Cards]];
    if (def.id === state.selectedCardId)
    {
        classes.push(SELECTED_TILE_CLASS);
    }
    if (def._newDraft)
    {
        classes.push(NEW_DRAFT_CLASS);
    }
    return classes.join(' ');
}

function cardStage(def, sc)
{
    const stage = document.createElement(TILE_TAG);
    stage.className = TileClass.stage;
    RenderCardWithLayers(
        def,
        stage,
        sc,
    );
    return stage;
}

function cardTile(def)
{
    const sc = ScoreCardEntry(def);
    const tile = BuildGalleryTile({
        kind: CARD_TILE_KIND,
        id: def.id,
        name: def.name,
        artNode: cardStage(def, sc),
        captionNodes: cardCaption(def, sc),
        captionClass: TileClass.meta,
        className: cardTileClassName(def),
    });
    tile.title = cardTileTitle(sc);
    tile.dataset.cardId = def.id;
    const selectTile = () =>
    {
        SelectStudioCard(def.id);
    };
    tile.addEventListener(DomEvent.Click, selectTile);
    tile.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.target === tile && SELECT_KEYS.has(event.key))
        {
            event.preventDefault();
            selectTile();
        }
    });
    decorateCardTile(tile, def);
    return tile;
}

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

function galleryTileSelector(kind, id)
{
    const tileClass = GalleryTileClass[kind];
    const idAttribute = `${DataAttributePrefix}${TileIdAttribute[kind]}`;
    return `.${tileClass}[${idAttribute}="${CSS.escape(id)}"]`;
}

function activeTile(kind)
{
    const id = activeEntities.get(kind);
    if (!id)
    {
        return null;
    }
    const grid = GalleryGrid(kind);
    return grid?.querySelector(galleryTileSelector(kind, id)) || null;
}

function scrollToActiveTile(kind)
{
    const tile = activeTile(kind);
    tile?.scrollIntoView?.(REVEAL_SCROLL_OPTIONS);
}

// Restoring a view (boot, a tab shown again) keeps a grouped gallery at its top, so its first
// section heading stays in view; choosing a tile still scrolls to it.
export function RevealActiveTile(kind)
{
    const tile = activeTile(kind);
    if (tile?.closest(SECTIONS_SELECTOR))
    {
        return;
    }
    scrollToActiveTile(kind);
}

// A setter called before a render shows its tile once that render lands.
function consumeReveal(kind)
{
    if (!pendingReveal.delete(kind))
    {
        return;
    }
    scrollToActiveTile(kind);
}

function markActiveTile(kind, activeId)
{
    const datasetKey = TileIdDatasetKey[kind];
    for (const tile of document.querySelectorAll(`.${GalleryTileClass[kind]}`))
    {
        tile.classList.toggle(SELECTED_TILE_CLASS, tile.dataset[datasetKey] === activeId);
    }
}

function renderActiveEntityViews(kind)
{
    GalleryView[kind].renderInspector();
    RenderArtTab();
    StudioUi.deckListPanelUi?.refresh();
    StudioUi.cardEditorDockUi?.refresh();
}

// Without render, a reveal waits for the next gallery render.
function selectGalleryEntity(
    kind,
    id,
    { render = true, reveal = false } = {},
)
{
    const { id: activeId } = activeEntities.set(kind, id);
    if (!render)
    {
        if (reveal)
        {
            pendingReveal.add(kind);
        }
        return activeId;
    }
    markActiveTile(kind, activeId);
    renderActiveEntityViews(kind);
    if (reveal)
    {
        scrollToActiveTile(kind);
    }
    return activeId;
}

export function SelectStudioCard(id, options = {})
{
    const activeId = selectGalleryEntity(
        GalleryKind.Cards,
        id,
        options,
    );
    const rendered = options.render !== false;
    if (rendered && activeId && IsNarrowLayout() && !StudioUi.cardEditorDockUi)
    {
        OpenInspectorSheet();
    }
    StudioUi.cardSaveButtonUi?.refresh();
    return activeId;
}

export function SelectStudioItem(key, options = {})
{
    return selectGalleryEntity(
        GalleryKind.Items,
        key,
        options,
    );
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
