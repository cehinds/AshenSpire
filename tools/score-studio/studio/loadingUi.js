// The gallery loading states and the card-art loading bar.
import {
    DEFAULT_ART_LOAD_TIMEOUT_MS,
    parseLoadingShotMode,
    artLoadingPercent,
    formatArtLoadingStatus,
    summarizeTileArtLoad,
} from '../loadingState.js';
import { StudioText } from '../studioText.js';
import loadingConfig from './loadingUi.json' with { type: 'json' };

// The ?shot= screenshot mode: 'loading', 'art-loading' or null.
export const LOADING_SHOT_MODE = parseLoadingShotMode(location.search);
const ART_LOADING_SHOT = loadingConfig.artLoadingShot;
// The art-loading screenshot shows this share of tiles settled and a few still loading.
const SHOT_SETTLED_SHARE = loadingConfig.shotSettledShare;
const SHOT_LOADING_TILES = loadingConfig.shotLoadingTiles;
const CARDS_GALLERY = loadingConfig.galleries.cards;
const ITEMS_GALLERY = loadingConfig.galleries.items;
const DEFAULT_CARDS_TITLE = StudioText(loadingConfig.titleKeys.cards);
const DEFAULT_ITEMS_TITLE = StudioText(loadingConfig.titleKeys.items);
const CARD_TILE_SELECTOR = loadingConfig.selectors.cardTile;
const IMAGE_SELECTOR = loadingConfig.selectors.image;
const ART_LOADING_CLASS = loadingConfig.classes.artLoading;
const ERROR_CLASS = loadingConfig.classes.error;
const ARIA_BUSY = loadingConfig.aria.busy;
const ARIA_TRUE = loadingConfig.aria.trueValue;
const ARIA_FALSE = loadingConfig.aria.falseValue;
// Each gallery's loading panel, its title and detail, and its grid: the gallery name plus these.
const GalleryIdSuffix = Object.freeze(loadingConfig.galleryIdSuffix);
const ArtLoadingBarId = Object.freeze(loadingConfig.artLoadingBarId);
const IMAGE_SETTLED_EVENTS = Object.freeze(loadingConfig.imageSettledEvents);

// While held, the galleries keep showing Loading even when a grid draws, so the default game
// never flashes before the saved work and project are in.
let loadingHeld = false;
let artLoadGeneration = 0;
let artLoadSafetyTimer = null;

function stopArtSafetyTimer()
{
    clearTimeout(artLoadSafetyTimer);
    artLoadSafetyTimer = null;
}

function setTextIfPresent(elementId, text)
{
    const element = document.getElementById(elementId);
    if (element)
    {
        element.textContent = text;
    }
}

function showLoadingPanel(
    gallery,
    visible,
    title,
    detail,
    error,
)
{
    const panel = document.getElementById(`${gallery}${GalleryIdSuffix.panel}`);
    if (!panel)
    {
        return;
    }
    panel.hidden = !visible;
    const busy = visible && !error;
    panel.setAttribute(
        ARIA_BUSY,
        busy
            ? ARIA_TRUE
            : ARIA_FALSE,
    );
    panel.classList.toggle(ERROR_CLASS, Boolean(error));
    if (title)
    {
        setTextIfPresent(`${gallery}${GalleryIdSuffix.title}`, title);
    }
    if (detail !== undefined)
    {
        setTextIfPresent(`${gallery}${GalleryIdSuffix.detail}`, detail);
    }
}

// The loading panel replaces the gallery's grid while it is shown.
function setGalleryLoading(
    gallery,
    visible,
    title,
    detail,
    error,
)
{
    showLoadingPanel(
        gallery,
        visible,
        title,
        detail,
        error,
    );
    const grid = document.getElementById(`${gallery}${GalleryIdSuffix.grid}`);
    if (grid)
    {
        grid.hidden = visible;
    }
}

function clearTileArtLoading(tileEntries)
{
    for (const entry of tileEntries)
    {
        entry.tile.classList.remove(ART_LOADING_CLASS);
    }
    SetCardsArtLoadingBar(false);
}

function showArtLoadingShot(tiles)
{
    const total = Math.max(1, tiles.length);
    const settled = Math.max(1, Math.round(total * SHOT_SETTLED_SHARE));
    const loadingTiles = tiles.slice(settled, settled + SHOT_LOADING_TILES);
    for (const tile of loadingTiles)
    {
        tile.classList.add(ART_LOADING_CLASS);
    }
    SetCardsArtLoadingBar(
        true,
        settled,
        total,
    );
}

function tilesWithImages(tiles)
{
    return tiles
        .map(tile => ({
            tile,
            imgs: [...tile.querySelectorAll(IMAGE_SELECTOR)],
        }))
        .filter(entry => entry.imgs.length > 0);
}

function summarizeEntries(tileEntries)
{
    return summarizeTileArtLoad(tileEntries.map(entry => entry.imgs));
}

// Marks each tile still loading and moves the bar; the latest gallery render wins.
function artProgressUpdater(token, tileEntries)
{
    return () =>
    {
        if (token !== artLoadGeneration)
        {
            return;
        }
        for (const entry of tileEntries)
        {
            const done = entry.imgs.every(img => img.complete);
            entry.tile.classList.toggle(ART_LOADING_CLASS, !done);
        }
        const summary = summarizeEntries(tileEntries);
        if (summary.complete)
        {
            stopArtSafetyTimer();
            SetCardsArtLoadingBar(false);
            return;
        }
        SetCardsArtLoadingBar(
            true,
            summary.settled,
            summary.total,
        );
    };
}

function listenForPendingImages(tileEntries, update)
{
    for (const entry of tileEntries)
    {
        const pendingImages = entry.imgs.filter(img => !img.complete);
        for (const img of pendingImages)
        {
            for (const eventName of IMAGE_SETTLED_EVENTS)
            {
                img.addEventListener(
                    eventName,
                    update,
                    { once: true },
                );
            }
        }
    }
}

export function NextPaint()
{
    return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

/** Keeps both galleries on their Loading state until ReleaseGalleryLoading. */
export function HoldGalleryLoading()
{
    loadingHeld = true;
}

/** Ends the hold and clears both galleries' Loading state. */
export function ReleaseGalleryLoading()
{
    loadingHeld = false;
    SetCardsLoading(false);
    SetItemsLoading(false);
}

export function SetCardsLoading(
    visible,
    title = DEFAULT_CARDS_TITLE,
    detail = '',
    { error = false } = {},
)
{
    if (!visible && loadingHeld)
    {
        return;
    }
    if (visible)
    {
        ++artLoadGeneration;
        stopArtSafetyTimer();
        SetCardsArtLoadingBar(false);
    }
    setGalleryLoading(
        CARDS_GALLERY,
        visible,
        title,
        detail,
        error,
    );
}

export function SetItemsLoading(
    visible,
    title = DEFAULT_ITEMS_TITLE,
    detail = '',
    { error = false } = {},
)
{
    if (!visible && loadingHeld)
    {
        return;
    }
    setGalleryLoading(
        ITEMS_GALLERY,
        visible,
        title,
        detail,
        error,
    );
}

export function SetCardsArtLoadingBar(
    visible,
    settled = 0,
    total = 0,
)
{
    const bar = document.getElementById(ArtLoadingBarId.bar);
    if (!bar)
    {
        return;
    }
    bar.hidden = !visible;
    if (!visible)
    {
        return;
    }
    setTextIfPresent(ArtLoadingBarId.text, formatArtLoadingStatus(settled, total));
    const fill = document.getElementById(ArtLoadingBarId.fill);
    if (fill)
    {
        fill.style.width = `${artLoadingPercent(settled, total)}${loadingConfig.percentUnit}`;
    }
}

// Tracks the card tiles' art as it loads, with a safety timeout so the bar never sticks.
export function TrackCardsArtLoading(grid)
{
    const token = ++artLoadGeneration;
    stopArtSafetyTimer();
    const tiles = [...grid.querySelectorAll(CARD_TILE_SELECTOR)];
    if (LOADING_SHOT_MODE === ART_LOADING_SHOT)
    {
        showArtLoadingShot(tiles);
        return;
    }
    const tileEntries = tilesWithImages(tiles);
    if (summarizeEntries(tileEntries).complete)
    {
        clearTileArtLoading(tileEntries);
        return;
    }
    const update = artProgressUpdater(token, tileEntries);
    update();
    listenForPendingImages(tileEntries, update);
    artLoadSafetyTimer = setTimeout(() =>
    {
        if (token !== artLoadGeneration)
        {
            return;
        }
        clearTileArtLoading(tileEntries);
    }, DEFAULT_ART_LOAD_TIMEOUT_MS);
}
