// The gallery's sections, the mockup's sectionTiles and renderGrid: each section's tile holder is
// filled with a New tile and the rows of its kind, in the display the section is set to. Row B
// plugs its search, filter and display in through ConfigureGallery.
import { FocusTile, PreserveCursor, VisibleTiles } from './navigation.js';
import { WorkspaceToast } from '../kit/toast.js';
import input from '../config/galleryInput.json' with { type: 'json' };
import gallery from '../config/galleryConfig.js';
import galleryViews from '../config/galleryViews.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { state } from '../../studioState.js';
import { SelectionOf } from '../../gallerySelection.js';
import { KindOfSection } from '../panels/panelsShared.js';
import { El } from '../kit/el.js';
import {
    BeginFaces,
    ForgetDetachedFaces,
    ForgetFacesIn,
    KeepFaces,
} from './galleryFaces.js';
import { GalleryEntries } from './galleryStudioSource.js';
import { NewTile } from './galleryNew.js';
import { ListColumnsFor } from './galleryInfo.js';
import {
    ForgetAllWaitingFills,
    ForgetDetachedFills,
    ForgetWaitingFillsIn,
} from './galleryLazy.js';
import { ListHead, ListTracks } from './galleryListRow.js';
import { RefitFaces } from '../cardPreview/cardPreviewFaces.js';
import { RenderTile } from './galleryTile.js';
import {
    ForgetKept,
    KeepTiles,
    PlaceTiles,
    RememberTiles,
} from './galleryTilesKeep.js';
import { ModeClassOf, ViewOf } from './galleryViews.js';
import { InspectedRecord, InspectorTarget, PendingSelection } from '../inspector/inspectorState.js';
import {
    CharacterGalleryFilterBar,
    MatchesCharacterGalleryFilter,
} from '../character/characterGalleryFilter.js';

const {
    classes,
    selectors,
    modes,
    kinds,
    limits,
    layout,
} = gallery;
const CARD_SIZED_KINDS = gallery.cardSizedKinds.kinds;
const { cards: CARDS_VIEW, list: LIST_VIEW } = galleryViews.views;
const LIST_WIDTHS = galleryViews.list.widthsProperty;
const settings = {
    queryOf: () => '',
    filterRows: rows => rows,
    displayOf: () => modes.default,
    isShown: () => true,
    applyLayout: () => undefined,
};
const previousIds = new Map();
let pass = null;
let preview;
let resizeWatcher;

// A direct object link can fall outside the current search or class filter.
// Preserve the filter and resolve the exception against fresh rows on every redraw.
export function PreviewFilteredEntry(entry)
{
    const previous = preview;
    preview = entry && (!settings.isShown(entry.kind) || !settings.filterRows([entry], entry.kind).length
        || (entry.kind === kinds.character && !MatchesCharacterGalleryFilter(entry)))
        ? { kind: entry.kind, id: entry.id }
        : null;
    if (entry && (previous || preview))
    {
        RedrawGallery();
    }
    return Boolean(preview);
}
let flash = {
    kind: null,
    id: null,
};

/** Replaces any of the gallery's inputs: queryOf(), filterRows(rows, kind), displayOf(kind),
 * isShown(kind), applyLayout() (sections or the combined set, before the sections fill). */
export function ConfigureGallery(changes)
{
    Object.assign(settings, changes);
}

// All sections of one paint share one read of Studio's data and one run of the face watcher.
// A new pass first lets go of holders an earlier pass built and the dock then threw away.
function sharedEntries()
{
    if (!pass)
    {
        ForgetDetachedFaces();
        ForgetDetachedFills();
        pass = GalleryEntries();
        KeepFaces(pass);
        queueMicrotask(() =>
        {
            pass = null;
        });
    }
    return pass;
}

function currentIdOf(kind, pending = PendingSelection())
{
    if (pending)
    {
        return pending.kind === kind ? pending.id : null;
    }
    if (kind === kinds.card)
    {
        return state.selectedCardId;
    }
    if (InspectedRecord()?.kind === kind)
    {
        return InspectedRecord().id;
    }
    return kind === kinds.item
        ? state.selectedItemKey
        : null;
}

function tileView(mode, columns)
{
    const pending = PendingSelection() ?? InspectorTarget();
    return {
        display: ViewOf(mode),
        columns,
        query: settings.queryOf(),
        flashId: flash.id,
        isChecked: entry => SelectionOf(entry.kind).isSelected(entry.id),
        isCurrent: entry => currentIdOf(entry.kind, pending) === entry.id,
    };
}

function setMode(tiles, mode, kindList, columns)
{
    const stale = [...tiles.classList].filter(name => name.startsWith(classes.modePrefix));
    tiles.classList.remove(...stale);
    tiles.classList.add(`${classes.modePrefix}${ModeClassOf(mode)}`);
    const isCardSized = kindList.some(kind => CARD_SIZED_KINDS.includes(kind));
    tiles.classList.toggle(classes.cardTiles, isCardSized && ViewOf(mode) === CARDS_VIEW);
    if (ViewOf(mode) === LIST_VIEW)
    {
        tiles.style.setProperty(LIST_WIDTHS, ListTracks(columns));
        return;
    }
    tiles.style.removeProperty(LIST_WIDTHS);
}

// Only this holder's waiting faces and fills are dropped, so a section redrawn alone leaves the
// tiles of the other sections to fill when they scroll near.
function forgetWaiting(tiles)
{
    ForgetFacesIn(tiles);
    ForgetWaitingFillsIn(tiles);
}

function rowsOf(kindList)
{
    const wanted = new Set(kindList);
    const rows = sharedEntries().filter(row => wanted.has(row.kind));
    const single = kindList.length === 1;
    return settings.filterRows(rows, single ? kindList[0] : null);
}

function headNodes(kindList, isCharacters, columns, view)
{
    return [
        ...(isCharacters
            ? [CharacterGalleryFilterBar()]
            : []),
        ...(view.display === LIST_VIEW
            ? [ListHead(columns)]
            : []),
        ...(isCharacters ? [] : [NewTile(kindList)]),
    ];
}

// The Cards view keeps the tiles whose rows did not change; the other views build them all.
function fillHolder(tiles, rows, view, heads)
{
    const keeps = view.display === CARDS_VIEW;
    const kept = keeps
        ? KeepTiles(tiles, rows, view, RenderTile)
        : null;
    if (kept)
    {
        PlaceTiles(tiles, heads, kept);
        RefitFaces(tiles);
        return;
    }
    forgetWaiting(tiles);
    const built = rows.map(row => RenderTile(row, view));
    PlaceTiles(tiles, heads, built);
    if (keeps)
    {
        RememberTiles(tiles, rows, built);
        return;
    }
    ForgetKept(tiles);
}

/** Fills a tile holder with the New tile and the rows of the kinds, and sets its head count. */
export function FillTiles(
    tiles,
    kindList,
    head,
)
{
    PreserveCursor();
    const isCharacters = kindList.length === 1 && kindList[0] === kinds.character;
    const rawRows = rowsOf(kindList);
    let rows = isCharacters
        ? rawRows.filter(MatchesCharacterGalleryFilter)
        : rawRows;
    if (preview && kindList.includes(preview.kind))
    {
        const match = row => row.kind === preview.kind && row.id === preview.id;
        const extra = sharedEntries().find(match);
        if (extra && !rows.some(match))
        {
            rows = [extra, ...rows];
        }
    }
    const mode = settings.displayOf(kindList[0]);
    const columns = ListColumnsFor(kindList);
    const view = tileView(mode, columns);
    setMode(
        tiles,
        mode,
        kindList,
        columns,
    );
    fillHolder(
        tiles,
        rows,
        view,
        headNodes(
            kindList,
            isCharacters,
            columns,
            view,
        ),
    );
    const count = head?.querySelector(selectors.headCount);
    if (count)
    {
        count.textContent = String(rows.length);
    }
    const searchEmpty = Boolean(String(view.query || '').trim()) && rows.length === 0;
    tiles.classList.toggle(classes.searchEmpty, searchEmpty);
    return rows.length;
}

/** The pane id of a gallery section node or docked section pane, as its kind. */
function kindOfHost(host)
{
    return KindOfSection(host.dataset.node || host.dataset.pane);
}

function sectionHosts()
{
    const nodes = [...document.querySelectorAll(selectors.sectionNode)];
    const panes = [...document.querySelectorAll(selectors.sectionPane)];
    return [...nodes, ...panes]
        .map(host => ({
            host,
            kind: kindOfHost(host),
        }))
        .filter(section => section.kind in kinds && !section.host.closest(selectors.hiddenFrame));
}

/** Fills one section host (a well node or a docked pane body) from Studio's data. */
export function FillSectionHost(host, kind)
{
    const tiles = host.querySelector(selectors.tiles);
    if (!tiles || !(kind in kinds))
    {
        return;
    }
    if (!settings.isShown(kind) && preview?.kind !== kind)
    {
        if (host.matches?.(selectors.sectionNode))
        {
            host.hidden = false;
        }
        forgetWaiting(tiles);
        ForgetKept(tiles);
        tiles.replaceChildren(
            El(DomTag.Div, layout.emptyClass, StudioText(gallery.textKeys.hiddenByFilter)),
        );
        return;
    }
    const rowCount = FillTiles(tiles, [kind], host.querySelector(selectors.head));
    if (host.matches?.(selectors.sectionNode))
    {
        host.hidden = Boolean(settings.queryOf().trim() && rowCount === 0);
    }
}

function newIdOfKind(kind, entries)
{
    const ids = entries.filter(row => row.kind === kind).map(row => row.id);
    const before = previousIds.get(kind);
    previousIds.set(kind, new Set(ids));
    if (!before?.size)
    {
        return null;
    }
    const added = ids.filter(id => !before.has(id));
    return added.length === 1
        ? added[0]
        : null;
}

export function RevealGalleryEntry(kind, id)
{
    const query = selectors.tileByKey.replace(gallery.selectorTokens.key, CSS.escape(id));
    const tile = [...document.querySelectorAll(query)]
        .find(candidate => candidate.dataset.tileKind === kind);
    tile?.scrollIntoView(gallery.scrollOptions);
}

/**
 * Reveal an object without changing filters or selection.
 * @param {object} target Object kind and id.
 */
export function RevealCurrent(target = InspectorTarget())
{
    const tile = VisibleTiles().find(node =>
        node.dataset.tileKind === target?.kind && node.dataset.key === target.id
    );
    if (tile)
    {
        FocusTile(tile);
        return;
    }
    WorkspaceToast(input.missing);
}

function flashNew(entries)
{
    const added = gallery.kindOrder
        .map(kind => ({
            kind,
            id: newIdOfKind(kind, entries),
        }))
        .find(found => found.id);
    if (!added)
    {
        return;
    }
    flash = added;
    setTimeout(() =>
    {
        flash = { kind: null, id: null };
        RedrawGallery();
    }, limits.flashMs);
}

// A resize changes the number of columns. Preserve a visible selection, not a scroll percentage.
function observeViewport(grid)
{
    if (!globalThis.ResizeObserver)
    {
        return;
    }
    resizeWatcher?.disconnect();
    let width = grid.clientWidth;
    let anchor;

    function remember()
    {
        if (grid.clientWidth !== width)
        {
            return;
        }
        const tile = grid.querySelector(selectors.activeTile);
        const top = tile?.getBoundingClientRect().top - grid.getBoundingClientRect().top;
        anchor = top < grid.clientHeight && top + tile.clientHeight > 0
            ? { id: tile.dataset.key, top }
            : null;
    }

    resizeWatcher = new ResizeObserver(() =>
    {
        if (!grid.clientWidth || width === grid.clientWidth)
        {
            return;
        }
        width = grid.clientWidth;
        const tile = grid.querySelector(selectors.activeTile);
        if (anchor && tile?.dataset.key === anchor.id && tile.clientHeight)
        {
            const top = tile.getBoundingClientRect().top - grid.getBoundingClientRect().top;
            grid.scrollTop += top - Math.min(anchor.top, layout.revealPadding);
        }
        remember();
    });
    resizeWatcher.observe(grid);
    grid.addEventListener(DomEvent.Scroll, remember);
    remember();
}

// Keep opening the Gallery on the inspected row without ever changing its saved type order.
function revealInitialSelection()
{
    const target = InspectorTarget();
    const grid = document.querySelector(selectors.grid);
    if (!grid || grid.scrollTop || !target)
    {
        return;
    }
    const query = selectors.tileByKey.replace(gallery.selectorTokens.key, CSS.escape(target.id));
    const tile = [...grid.querySelectorAll(query)].find(node => node.dataset.tileKind === target.kind);
    if (tile?.clientHeight)
    {
        const offset = tile.getBoundingClientRect().top - grid.getBoundingClientRect().top;
        grid.scrollTop = Math.max(0, offset - layout.revealPadding);
        observeViewport(grid);
    }
}

/** Draws every section of the gallery again from Studio's data. */
export function RedrawGallery()
{
    PreserveCursor();
    BeginFaces();
    ForgetAllWaitingFills();
    const entries = sharedEntries();
    const initial = !previousIds.size;
    flashNew(entries);
    settings.applyLayout();
    sectionHosts().forEach(({ host, kind }) => FillSectionHost(host, kind));
    if (initial)
    {
        requestAnimationFrame(revealInitialSelection);
    }
    if (flash.id)
    {
        RevealGalleryEntry(flash.kind, flash.id);
    }
}

/** Marks the tiles that are the active card or equipment, without a redraw. */
export function MarkCurrentTiles(galleryKind)
{
    const kind = gallery.galleryKinds[galleryKind] ?? galleryKind;
    const activeId = currentIdOf(kind, PendingSelection() ?? InspectorTarget());
    const query = selectors.currentTiles.replace(gallery.selectorTokens.kind, kind);
    document.querySelectorAll(query).forEach(tile =>
    {
        tile.classList.toggle(classes.current, tile.dataset[gallery.attributes.key] === activeId);
    });
}
