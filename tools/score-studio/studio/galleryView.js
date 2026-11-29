// Gallery view chrome: the rank, type, class and rarity choices, the gallery tabs, each gallery's
// remembered scroll, and the art redraw that follows an art layer edit.
import { RankName } from '../../../src/model/combatPower.js';
import { GalleryKind, PerGallery } from '../workingContext.js';
import { state, StudioUi } from './studioState.js';
import { Capitalise, EscapeHtml } from './studioCore.js';
import { RenderCardsGrid, RevealActiveTile } from './cardGallery.js';
import { IsNarrowLayout } from './studioEnv.js';
import { RenderItemsGrid } from './itemsGallery.js';
import { StudioText } from '../studioText.js';

const GalleryGridId = Object.freeze({
    [GalleryKind.Cards]: 'cards-grid',
    [GalleryKind.Items]: 'items-grid',
});
const STUDIO_TAB_SELECTOR = '.studio-tab';
const STUDIO_TAB_DATA_ATTRIBUTE = 'data-tab';
const RANK_FILTER_ID = 'filter-rank';
const OPTION_TAG = 'option';
const FilterAllKey = Object.freeze({
    ranks: 'dialogs.cardFilters.allRanks',
    types: 'dialogs.cardFilters.allTypes',
    classes: 'dialogs.cardFilters.allClasses',
});
const PoolLabelKey = Object.freeze({
    activeDeck: 'gallery.pool.activeDeck',
    core: 'gallery.pool.core',
});
// The rank filter's last rank when scoring.json sets no maxRank.
const DEFAULT_MAX_RANK = 10;
const ART_TARGET_ITEMS = 'items';
const POOL_LABEL_SELECTOR = '.pool-label';
// The card field each select offers choices from,
// and the value a card without that field counts as.
const CardOptionField = Object.freeze({
    type: {
        field: 'type',
        fallback: 'attack',
    },
    class: {
        field: 'class',
        fallback: 'colorless',
    },
    rarity: {
        field: 'rarity',
        fallback: 'common',
    },
});
const CardOptionSelectId = Object.freeze({
    filterType: 'filter-type',
    filterClass: 'filter-class',
    editClass: 'edit-class',
    editRarity: 'edit-rarity',
});

export const FILTER_ALL = 'all';

// Each gallery keeps its own place: the grid scrolls on desktop, the page on narrow screens.
const galleryScroll = PerGallery(null);

export function GalleryGrid(kind)
{
    return document.getElementById(GalleryGridId[kind]);
}

function allRanksOptionHtml()
{
    return `<option value="${FILTER_ALL}">${EscapeHtml(StudioText(FilterAllKey.ranks))}</option>`;
}

export function PopulateRankFilter()
{
    const select = document.getElementById(RANK_FILTER_ID);
    const previous = select.value;
    select.innerHTML = allRanksOptionHtml();
    const maxRank = state.scoring.rank?.maxRank ?? DEFAULT_MAX_RANK;
    for (let rank = 0; rank <= maxRank; rank++)
    {
        const option = document.createElement(OPTION_TAG);
        option.value = String(rank);
        option.textContent = RankName(rank);
        select.appendChild(option);
    }
    select.value = previous || FILTER_ALL;
}

function fallbackChoice(allLabel, values)
{
    return allLabel
        ? FILTER_ALL
        : values[0] ?? '';
}

// Fills a select with the values that actually occur,
// keeping the current choice when it still exists.
function fillSelect(
    select,
    values,
    allLabel = null,
)
{
    const previous = select.value;
    select.innerHTML = '';
    if (allLabel)
    {
        select.append(new Option(allLabel, FILTER_ALL));
    }
    for (const value of values)
    {
        select.append(new Option(Capitalise(value), value));
    }
    const keep = previous === FILTER_ALL
        ? Boolean(allLabel)
        : values.includes(previous);
    select.value = keep
        ? previous
        : fallbackChoice(allLabel, values);
}

export function ShowGallery(kind)
{
    if (kind === StudioUi.activeGallery)
    {
        return;
    }
    const tabSelector = `${STUDIO_TAB_SELECTOR}[${STUDIO_TAB_DATA_ATTRIBUTE}="${kind}"]`;
    document.querySelector(tabSelector)?.click();
}

export function RememberGalleryScroll(kind)
{
    const gridScrollTop = GalleryGrid(kind)?.scrollTop || 0;
    galleryScroll[kind] = {
        grid: gridScrollTop,
        page: window.scrollY,
    };
}

function restoreSavedGalleryScroll(kind)
{
    const saved = galleryScroll[kind];
    const grid = GalleryGrid(kind);
    if (!saved || !grid)
    {
        return;
    }
    grid.scrollTop = saved.grid;
    if (IsNarrowLayout())
    {
        window.scrollTo(0, saved.page);
    }
}

export function RestoreGalleryScroll(kind)
{
    restoreSavedGalleryScroll(kind);
    RevealActiveTile(kind);
}

export function RefreshGalleryArtSoon()
{
    if (StudioUi.artGalleryFrame !== null)
    {
        return;
    }
    StudioUi.artGalleryFrame = requestAnimationFrame(() =>
    {
        StudioUi.artGalleryFrame = null;
        if (state.artTarget === ART_TARGET_ITEMS)
        {
            RenderItemsGrid();
            return;
        }
        RenderCardsGrid();
    });
}

function distinctCardValues({ field, fallback })
{
    const values = state.cards.map(card => card[field] || fallback);
    return [...new Set(values)].sort();
}

function cardClassChoices()
{
    const customClassIds = (state.customClasses || []).map(customClass => customClass.id);
    const classes = [
        ...distinctCardValues(CardOptionField.class),
        ...customClassIds,
    ];
    return [...new Set(classes)].sort();
}

function poolLabelText()
{
    const activeDeck = (state.customDecks || []).find(deck => deck.isActiveDeckList);
    const total = state.cards.length;
    if (!activeDeck)
    {
        return StudioText(PoolLabelKey.core, { total });
    }
    return StudioText(PoolLabelKey.activeDeck, {
        name: activeDeck.name,
        count: activeDeck.cardIds.length,
        total,
    });
}

function selectById(id)
{
    return document.getElementById(id);
}

// Type, class and rarity choices come from the loaded cards (+ custom classes),
// so no option matches nothing.
export function PopulateCardOptions()
{
    const types = distinctCardValues(CardOptionField.type);
    const classes = cardClassChoices();
    const rarities = distinctCardValues(CardOptionField.rarity);
    fillSelect(
        selectById(CardOptionSelectId.filterType),
        types,
        StudioText(FilterAllKey.types),
    );
    fillSelect(
        selectById(CardOptionSelectId.filterClass),
        classes,
        StudioText(FilterAllKey.classes),
    );
    fillSelect(selectById(CardOptionSelectId.editClass), classes);
    fillSelect(selectById(CardOptionSelectId.editRarity), rarities);
    StudioUi.studioToolsUi?.populateDeckAndClassDropdowns();
    const poolText = poolLabelText();
    document.querySelectorAll(POOL_LABEL_SELECTOR).forEach(label =>
    {
        label.textContent = poolText;
    });
}
