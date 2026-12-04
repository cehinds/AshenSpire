// The active card or item of a gallery: which tile is marked, scrolled into view and selected.
// Split from cardGallery.js with no change in behaviour; cardGallery.js re-exports the setters.
import {
    GalleryKind,
    TileIdAttribute,
    TileIdDatasetKey,
    DataAttributePrefix,
} from '../workingContext.js';
import { state, StudioUi } from './studioState.js';
import { RenderArtTab } from './artTab.js';
import { GalleryGrid } from './galleryView.js';
import { IsNarrowLayout } from './studioEnv.js';
import { OpenInspectorSheet } from './inspectorSheet.js';
import { activeEntities, GalleryView } from './cardGallery.js';
import { NotifyGallerySelected } from './workspace/gallery/galleryRedraw.js';

export const GalleryTileClass = Object.freeze({
    [GalleryKind.Cards]: 'studio-card-tile',
    [GalleryKind.Items]: 'item-grid-tile',
});
export const SELECTED_TILE_CLASS = 'is-selected';
const SECTIONS_SELECTOR = '.gal-sections';
const REVEAL_SCROLL_OPTIONS = Object.freeze({ block: 'nearest' });
const pendingReveal = new Set();

/** The CSS selector of one gallery tile, by kind and id. */
export function GalleryTileSelector(kind, id)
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
    return grid?.querySelector(GalleryTileSelector(kind, id)) || null;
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
export function consumeReveal(kind)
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
    NotifyGallerySelected(kind);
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
