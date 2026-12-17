// Gallery view chrome: the rank, type, class and rarity choices, and the gallery tabs.
// It also keeps each gallery's scroll and redraws art after an art layer edit.
import galleryConfig from './galleryView.json' with { type: 'json' };
import { RankName } from '../../../src/model/combatPower.js';
import {
    CARD_RARITIES,
    CARD_TYPES,
} from '../../../src/model/schemas.js';
import { GalleryKind, PerGallery } from '../workingContext.js';
import { state, StudioUi } from './studioState.js';
import { Capitalise } from './studioCore.js';
import {
    GalleryClasses,
    GalleryClassName,
    IsGameClassId,
} from './galleryClasses.js';
import { RenderCardsGrid, RevealActiveTile } from './cardGallery.js';
import { IsNarrowLayout } from './studioEnv.js';
import { RenderItemsGrid } from './itemsGallery.js';
import {
    DomIds,
    DomSelectors,
    FillConfigTemplate,
} from './kit/studioConfig.js';
import { TextGroup } from './kit/text.js';
import { FillSelect } from './kit/optionList.js';
import { MaxRank } from './scoringRules.js';

const GalleryGridId = Object.freeze({
    [GalleryKind.Cards]: DomIds.cardsGrid,
    [GalleryKind.Items]: galleryConfig.itemsGridId,
});
const RANK_FILTER_ID = galleryConfig.rankFilterId;
const filterText = TextGroup(galleryConfig.textGroups.cardFilters);
const poolText = TextGroup(galleryConfig.textGroups.pool);
const ART_TARGET_ITEMS = galleryConfig.artTargetItems;
const POOL_LABEL_SELECTOR = galleryConfig.poolLabelSelector;
// The card field each select offers choices from, and the value a card without it counts as.
const CardOptionField = Object.freeze(galleryConfig.cardOptionFields);
const CardOptionSelectId = Object.freeze(galleryConfig.selectIds);

export const FILTER_ALL = galleryConfig.filterAll;

// Each gallery keeps its own place: the grid scrolls on desktop, the page on narrow screens.
const galleryScroll = PerGallery(null);

export function GalleryGrid(kind)
{
    return document.getElementById(GalleryGridId[kind]);
}

export function PopulateRankFilter()
{
    const select = document.getElementById(RANK_FILTER_ID);
    const maxRank = MaxRank();
    const ranks = [];
    for (let rank = 0; rank <= maxRank; rank++)
    {
        ranks.push([
            String(rank),
            RankName(rank),
        ]);
    }
    FillSelect(
        select,
        ranks,
        {
            placeholder: [
                FILTER_ALL,
                filterText.allRanks(),
            ],
            selected: select.value || FILTER_ALL,
        },
    );
}

// Fills a select with the values that occur, keeping the current choice when it still exists.
function fillSelect(
    select,
    values,
    allLabel = null,
    labelOf = Capitalise,
)
{
    const options = values.map(value => [
        value,
        labelOf(value),
    ]);
    FillSelect(
        select,
        options,
        {
            placeholder: allLabel
                ? [
                    FILTER_ALL,
                    allLabel,
                ]
                : null,
            keepCurrent: true,
            fallback: allLabel
                ? FILTER_ALL
                : (values[0] ?? ''),
        },
    );
}

export function ShowGallery(kind)
{
    if (kind === StudioUi.activeGallery)
    {
        return;
    }
    const tabSelector = FillConfigTemplate(DomSelectors.workspaceTab, { tab: kind });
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

// The game's own list first, then any other value a loaded card holds, so an empty project
// still offers every choice.
function distinctCardValues({ field, fallback }, gameValues = [])
{
    const values = state.cards.map(card => card[field] || fallback);
    const others = [...new Set(values)].filter(value => !gameValues.includes(value)).sort();
    return [
        ...gameValues,
        ...others,
    ];
}

// The project's classes by name, plus card class values that are not game classes, so a class
// the project dropped is not offered.
function cardClassChoices()
{
    const projectIds = GalleryClasses().map(row => row.id);
    const otherValues = distinctCardValues(CardOptionField.class)
        .filter(value => !IsGameClassId(value));
    return [...new Set([
        ...projectIds,
        ...otherValues,
    ])].sort();
}

function classLabel(classId)
{
    const name = GalleryClassName(classId);
    return name === classId
        ? Capitalise(classId)
        : name;
}

function poolLabelText()
{
    const activeDeck = (state.customDecks || []).find(deck => deck.isActiveDeckList);
    const total = state.cards.length;
    if (!activeDeck)
    {
        return poolText.core({ total });
    }
    return poolText.activeDeck({
        name: activeDeck.name,
        count: activeDeck.cardIds.length,
        total,
    });
}

function selectById(id)
{
    return document.getElementById(id);
}

// Type, class and rarity choices come from loaded cards and custom classes, so none match nothing.
export function PopulateCardOptions()
{
    const types = distinctCardValues(CardOptionField.type, CARD_TYPES);
    const classes = cardClassChoices();
    const rarities = distinctCardValues(CardOptionField.rarity, CARD_RARITIES);
    fillSelect(
        selectById(CardOptionSelectId.filterType),
        types,
        filterText.allTypes(),
    );
    fillSelect(
        selectById(CardOptionSelectId.filterClass),
        classes,
        filterText.allClasses(),
        classLabel,
    );
    fillSelect(
        selectById(CardOptionSelectId.editClass),
        classes,
        null,
        classLabel,
    );
    fillSelect(selectById(CardOptionSelectId.editRarity), rarities);
    StudioUi.studioToolsUi?.populateDeckAndClassDropdowns();
    const poolTextLine = poolLabelText();
    document.querySelectorAll(POOL_LABEL_SELECTOR).forEach(label =>
    {
        label.textContent = poolTextLine;
    });
}
