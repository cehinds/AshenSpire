// The Items gallery: weapon, armour and relic tiles with their filters and sort, and the item face.
// The item inspector beside it is itemInspector.js.
import { renderEquipmentCard } from '../../../src/ui/components/equipmentCard.js';
import { renderCollectibleCard } from '../../../src/ui/components/collectibleCard.js';
import { RankName } from '../../../src/model/combatPower.js';
import { livePieceFromEntry, scoreItemEntry } from '../itemStudio.js';
import { filterMembership } from '../deckCatalog.js';
import { GetLoadout } from '../loadoutStore.js';
import { GalleryKind } from '../workingContext.js';
import { state, StudioUi } from './studioState.js';
import { Clone, EscapeHtml, studioRegistries } from './studioCore.js';
import { SetItemsLoading } from './loadingUi.js';
import { BeginGalleryRender, FinishGalleryRender, SelectStudioItem } from './cardGallery.js';
import { StudioText } from '../studioText.js';
import { DecorateTile, SyncTileChecks } from './kit/tileActions.js';
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import {
    MatchesToolbar,
    SortRows,
    ToolbarViewFor,
} from './galleryToolbarModel.js';

const FILTER_ALL = 'all';
const ITEMS_DECK_KIND = 'items';
const RELIC = 'relic';
const WEAPON = 'weapon';
const ARMOUR = 'armour';
// The game's own type line on a relic's face (smithUpgradeModal.js passes the same word).
const RELIC_TYPE_LABEL = 'Relic';
const INSPECT_LEVEL = 'inspect';
const GLANCE_LEVEL = 'glance';
const ItemSort = Object.freeze({
    rankDesc: 'rank-desc',
    cpDesc: 'cp-desc',
    cpAsc: 'cp-asc',
    name: 'name',
});
const DEFAULT_SORT = ItemSort.rankDesc;
const ItemText = Object.freeze({
    gearPoise: 'gallery.itemTiles.gearPoise',
    cpRank: 'gallery.itemTiles.cpRank',
    count: 'gallery.itemTiles.count',
});
const ItemClass = Object.freeze({
    meta: 'item-tile-meta',
    kindPill: 'item-kind-pill',
    tile: 'item-grid-tile',
    selected: 'is-selected',
});
const ITEMS_GRID_ID = 'items-grid';
const ITEMS_COUNT_ID = 'items-count';
const ELEMENT_TAG = 'div';
const ITEM_TILE_KIND = toolbarConfig.tileKinds.item;
const ITEM_SORT_ACCESSORS = Object.freeze({
    idOf: row => row.entry.key,
    nameOf: row => row.entry.name,
    classOf: row => row.entry.class || row.entry.classId || row.entry.assignedClassId,
});
const CLICK_EVENT = 'click';
const CARD_HOST_STYLE = Object.freeze({
    width: '100%',
    display: 'flex',
    justifyContent: 'center',
});
// Rank filter values from this one up match every rank at least as high.
const TOP_RANK_FILTER = 5;
const ENTRY_COPY_KEYS = Object.freeze([
    'props',
    'tags',
    'passives',
    'triggers',
    'mods',
]);
const ITEM_FILTER_IDS = Object.freeze({
    search: 'item-filter-search',
    kind: 'item-filter-kind',
    rarity: 'item-filter-rarity',
    rank: 'item-filter-rank',
    deck: 'filter-item-deck',
    sort: 'item-filter-sort',
});

function filterValue(id)
{
    return document.getElementById(id)?.value || FILTER_ALL;
}

function itemCardOptions(level)
{
    return {
        interactive: false,
        inspection: false,
        level,
        itemLayerConfig: state.itemArtLayers,
    };
}

function weaponPiece(entry)
{
    const armaments = studioRegistries.equipment.armaments;
    const resolved = armaments.find((armament) => armament.id === entry.id);
    if (!resolved)
    {
        return livePieceFromEntry(entry);
    }
    return {
        ...resolved,
        ...livePieceFromEntry(entry),
        itemTypes: resolved.itemTypes,
        tags: resolved.tags,
        propertyTags: resolved.propertyTags,
    };
}

function armourPiece(entry)
{
    const classId = entry.raw?.classId;
    const armour = studioRegistries.equipment.armour;
    const resolved = armour.find((piece) => piece.id === entry.id && piece.classId === classId);
    if (!resolved)
    {
        return livePieceFromEntry(entry);
    }
    return {
        ...resolved,
        ...livePieceFromEntry(entry),
        tags: resolved.tags,
        propertyTags: resolved.propertyTags,
    };
}

// The edited entry as a live piece, its own lists copied over the authored ones.
function entryPiece(entry)
{
    const piece = livePieceFromEntry(entry);
    for (const key of ENTRY_COPY_KEYS)
    {
        if (entry[key] != null)
        {
            piece[key] = Clone(entry[key]);
        }
    }
    return piece;
}

function previewPiece(entry, preferEntry)
{
    if (preferEntry)
    {
        return entryPiece(entry);
    }
    if (entry.kind === RELIC && studioRegistries.relics.has(entry.id))
    {
        return {
            ...studioRegistries.relics.get(entry.id),
            name: entry.name,
            rarity: entry.rarity,
        };
    }
    if (entry.kind === WEAPON)
    {
        return weaponPiece(entry);
    }
    if (entry.kind === ARMOUR)
    {
        return armourPiece(entry);
    }
    return livePieceFromEntry(entry);
}

export function RenderItemCardPreview(
    entry,
    container,
    level = INSPECT_LEVEL,
    { preferEntry = false } = {},
)
{
    if (!entry || !container)
    {
        return;
    }
    container.innerHTML = '';
    const piece = previewPiece(entry, preferEntry);
    const options = itemCardOptions(level);
    const rendered = entry.kind === RELIC
        ? renderCollectibleCard(
            studioRegistries,
            piece,
            RELIC_TYPE_LABEL,
            options,
        )
        : renderEquipmentCard(
            studioRegistries,
            piece,
            options,
        );
    container.appendChild(rendered.card);
}

function matchesRank(rankFilter, rank)
{
    const wanted = Number(rankFilter);
    return wanted >= TOP_RANK_FILTER
        ? rank >= TOP_RANK_FILTER
        : rank === wanted;
}

function itemSearchText(entry, score)
{
    const gear = `${entry.gearType || ''} ${entry.gearGroup || ''}`;
    const lists = `${(entry.mods || []).join(' ')} ${(entry.props || []).join(' ')}`;
    const text =
        `${entry.name} ${entry.id} ${entry.kind} ${gear} ${score.convention.name} ${lists}`;
    return text.toLowerCase();
}

function readItemFilters()
{
    const search = document.getElementById(ITEM_FILTER_IDS.search)?.value || '';
    return {
        query: search.trim().toLowerCase(),
        kind: filterValue(ITEM_FILTER_IDS.kind),
        rarity: filterValue(ITEM_FILTER_IDS.rarity),
        rank: filterValue(ITEM_FILTER_IDS.rank),
        deckSet: filterMembership(
            state,
            filterValue(ITEM_FILTER_IDS.deck),
            ITEMS_DECK_KIND,
        ),
    };
}

function passesItemFilters(entry, filters)
{
    if (filters.deckSet && !filters.deckSet.has(entry.key))
    {
        return false;
    }
    const score = scoreItemEntry(
        entry,
        state.scoring,
        state.itemRules,
    );
    const toolbarRow = {
        classId: entry.class || entry.classId || entry.assignedClassId,
        kind: entry.kind,
    };
    if (!MatchesToolbar(ToolbarViewFor(GalleryKind.Items), toolbarRow))
    {
        return false;
    }
    if (filters.kind !== FILTER_ALL && entry.kind !== filters.kind)
    {
        return false;
    }
    if (filters.rarity !== FILTER_ALL && entry.rarity !== filters.rarity)
    {
        return false;
    }
    if (filters.rank !== FILTER_ALL && !matchesRank(filters.rank, score.rank))
    {
        return false;
    }
    return !filters.query || itemSearchText(entry, score).includes(filters.query);
}

/** True when the Items deck filter shows a loadout, so a loadout edit changes the grid. */
export function ItemsFilteredByLoadout()
{
    return GetLoadout(filterValue(ITEM_FILTER_IDS.deck)) !== null;
}

export function GetFilteredItems()
{
    const filters = readItemFilters();
    return state.items.filter((entry) => passesItemFilters(entry, filters));
}

function compareItems(
    sort,
    first,
    second,
)
{
    const byName = () => first.entry.name.localeCompare(second.entry.name);
    if (sort === ItemSort.cpDesc)
    {
        return second.score.cp - first.score.cp || byName();
    }
    if (sort === ItemSort.cpAsc)
    {
        return first.score.cp - second.score.cp || byName();
    }
    if (sort === ItemSort.name)
    {
        return byName();
    }
    return second.score.rank - first.score.rank || second.score.cp - first.score.cp || byName();
}

function gearPoiseText(gear, poise)
{
    return StudioText(ItemText.gearPoise, {
        gear,
        poise,
    });
}

function itemSubtitle(entry)
{
    if (entry.kind === WEAPON)
    {
        return gearPoiseText(entry.gearType || WEAPON, entry.poiseDamage);
    }
    return entry.kind === ARMOUR
        ? gearPoiseText(entry.gearGroup || ARMOUR, entry.poise)
        : RELIC;
}

function itemTileMeta(entry, score)
{
    const meta = document.createElement(ELEMENT_TAG);
    meta.className = ItemClass.meta;
    const subtitle = EscapeHtml(itemSubtitle(entry));
    const pill = `<span class="${ItemClass.kindPill}">${subtitle}</span>`;
    const cpRank = StudioText(ItemText.cpRank, {
        cp: `<strong>${EscapeHtml(score.cp)}</strong>`,
        rank: EscapeHtml(RankName(score.rank)),
    });
    meta.innerHTML = `${pill}<span>${cpRank}</span>`;
    return meta;
}

function itemTile(entry, score)
{
    const tile = document.createElement(ELEMENT_TAG);
    const selected = entry.key === state.selectedItemKey
        ? ` ${ItemClass.selected}`
        : '';
    tile.className = ItemClass.tile + selected;
    tile.dataset.itemKey = entry.key;
    const cardHost = document.createElement(ELEMENT_TAG);
    Object.assign(cardHost.style, CARD_HOST_STYLE);
    RenderItemCardPreview(
        entry,
        cardHost,
        GLANCE_LEVEL,
    );
    tile.appendChild(cardHost);
    tile.appendChild(itemTileMeta(entry, score));
    tile.addEventListener(CLICK_EVENT, () => SelectStudioItem(entry.key));
    StudioUi.cardEditorDockUi?.decorateItemTile?.(tile, entry);
    DecorateTile(
        tile,
        {
            kind: ITEM_TILE_KIND,
            id: entry.key,
            name: entry.name,
        },
    );
    return tile;
}

// The filtered items with their scores, in the chosen sort order.
/** The filtered items with their scores, in the order the gallery shows them. */
export function SortedFilteredItems()
{
    const sort = document.getElementById(ITEM_FILTER_IDS.sort)?.value || DEFAULT_SORT;
    const filtered = GetFilteredItems().map((entry) => ({
        entry,
        score: scoreItemEntry(
            entry,
            state.scoring,
            state.itemRules,
        ),
    }));
    filtered.sort((first, second) =>
        compareItems(
            sort,
            first,
            second,
        )
    );
    return SortRows(
        ToolbarViewFor(GalleryKind.Items),
        filtered,
        ITEM_SORT_ACCESSORS,
        state.galleryOrder?.items,
    );
}

function showItemsCount(shown)
{
    const countElement = document.getElementById(ITEMS_COUNT_ID);
    if (!countElement)
    {
        return;
    }
    countElement.textContent = StudioText(ItemText.count, {
        shown,
        total: state.items.length,
    });
}

export function RenderItemsGrid()
{
    const grid = document.getElementById(ITEMS_GRID_ID);
    if (!grid)
    {
        return;
    }
    const filtered = SortedFilteredItems();
    showItemsCount(filtered.length);
    const galleryView = BeginGalleryRender(
        GalleryKind.Items,
        grid,
        filtered.map(({ entry }) => entry.key),
    );
    grid.innerHTML = '';
    for (const { entry, score } of filtered)
    {
        grid.appendChild(itemTile(entry, score));
    }
    StudioUi.cardEditorDockUi?.refresh();
    SyncTileChecks(grid, ITEM_TILE_KIND);
    SetItemsLoading(false);
    FinishGalleryRender(
        GalleryKind.Items,
        grid,
        galleryView,
    );
}
