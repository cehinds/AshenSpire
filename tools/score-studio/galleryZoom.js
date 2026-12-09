import { StudioText } from './studioText.js';
import { EmitStudioEvent, StudioEventNames } from './studio/studioEvents.js';
import { StorageKeys } from './studio/kit/storage.js';
import { DomEvent } from './studio/kit/dom.js';

// Gallery density changes tile widths, never the page or inspector transform.
export const DEFAULT_GALLERY_SIZE = 185;
export const MIN_GALLERY_SIZE = 110;
export const MAX_GALLERY_SIZE = 360;
export const GALLERY_ZOOM_KEYS = Object.freeze({
    cards: StorageKeys.galleryZoomCards,
    items: StorageKeys.galleryZoomItems,
});

// Each gallery's grid, size controls and the tile width property the size sets.
const ZOOM_CONTROLS = Object.freeze(
    {
        cards: Object.freeze(
            {
                grid: 'cards-grid',
                slider: 'card-scale-slider',
                output: 'card-zoom-value',
                reset: 'card-zoom-reset',
                widthProperty: '--card-tile-width',
            },
        ),
        items: Object.freeze(
            {
                grid: 'items-grid',
                slider: 'item-scale-slider',
                output: 'item-zoom-value',
                reset: 'item-zoom-reset',
                widthProperty: '--item-tile-width',
            },
        ),
    },
);
const ANCHOR_TILE_SELECTOR = '.studio-card-tile, .item-grid-tile, .studio-add-card-tile';
const PERCENT_SCALE = 100;

const normalizedSize = value =>
{
    const n = typeof value === 'number' || typeof value === 'string' && value.trim()
        ? Number(value)
        : NaN;
    return Number.isFinite(n)
        ? Math.max(MIN_GALLERY_SIZE, Math.min(MAX_GALLERY_SIZE, Math.round(n)))
        : DEFAULT_GALLERY_SIZE;
};

export function initGalleryZoom(
    { document: doc = globalThis.document, storage, onCardsResize, onItemsResize } = {},
)
{
    if (!doc)
    {
        throw new Error('Gallery zoom requires a document');
    }
    if (storage === undefined)
    {
        try
        {
            storage = globalThis.localStorage;
        }
        catch
        {
            storage = null;
        }
    }
    const kinds = ['cards', 'items'], sizes = {}, wheelTargets = {}, controls = {};
    for (const kind of kinds)
    {
        let saved;
        try
        {
            saved = storage?.getItem(GALLERY_ZOOM_KEYS[kind]);
        }
        catch
        {
            /* Optional persistence. */
        }
        sizes[kind] = wheelTargets[kind] = normalizedSize(saved);
        const ids = ZOOM_CONTROLS[kind];
        controls[kind] = {
            grid: doc.getElementById(ids.grid),
            slider: doc.getElementById(ids.slider),
            output: doc.getElementById(ids.output),
            reset: doc.getElementById(ids.reset),
            resize: kind === 'cards' ? onCardsResize : onItemsResize,
        };
    }
    function checkKind(kind)
    {
        if (!kinds.includes(kind))
        {
            throw new Error(`Unknown gallery '${kind}'`);
        }
    }
    function scrollContainer(grid)
    {
        for (let node = grid; node && node !== doc; node = node.parentElement || node.parentNode)
        {
            const style = doc.defaultView?.getComputedStyle?.(node);
            if (
                style && /(auto|scroll)/.test(style.overflowY)
                && node.scrollHeight > node.clientHeight
            )
            {
                return node;
            }
        }
        return doc.scrollingElement || doc.body;
    }
    function anchorFor(grid, event)
    {
        const tile = event.target?.closest?.(ANCHOR_TILE_SELECTOR);
        if (!tile || !grid.contains?.(tile))
        {
            return null;
        }
        const rect = tile.getBoundingClientRect();
        if (!rect.width || !rect.height)
        {
            return null;
        }
        return {
            tile,
            scroll: scrollContainer(grid),
            x: event.clientX,
            y: event.clientY,
            fx: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
            fy: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
        };
    }
    function apply(kind, value, anchor)
    {
        checkKind(kind);
        const size = normalizedSize(value),
            control = controls[kind],
            changed = sizes[kind] !== size;
        sizes[kind] = wheelTargets[kind] = size;
        control.grid?.style.setProperty(ZOOM_CONTROLS[kind].widthProperty, `${size}px`);
        if (control.slider)
        {
            control.slider.value = String(size);
        }
        const percent = StudioText(
            'gallery.zoom.percent',
            { percent: Math.round(size / DEFAULT_GALLERY_SIZE * PERCENT_SCALE) },
        );
        if (control.output)
        {
            control.output.textContent = percent;
        }
        EmitStudioEvent(StudioEventNames.zoom);
        if (control.slider)
        {
            control.slider.setAttribute('aria-valuetext', percent);
        }
        try
        {
            storage?.setItem(GALLERY_ZOOM_KEYS[kind], String(size));
        }
        catch
        {
            /* Zoom still works without storage. */
        }
        if (anchor?.tile.isConnected && anchor.scroll)
        {
            const next = anchor.tile.getBoundingClientRect();
            anchor.scroll.scrollLeft += next.left + anchor.fx * next.width - anchor.x;
            anchor.scroll.scrollTop += next.top + anchor.fy * next.height - anchor.y;
        }
        if (changed)
        {
            control.resize?.(size);
        }
        return size;
    }
    for (const kind of kinds)
    {
        const { grid, slider, reset } = controls[kind];
        if (slider)
        {
            slider.min = String(MIN_GALLERY_SIZE);
            slider.max = String(MAX_GALLERY_SIZE);
            slider.step = '1';
            slider.addEventListener(DomEvent.Input, () => apply(kind, slider.value));
        }
        reset?.addEventListener(DomEvent.Click, () => apply(kind, DEFAULT_GALLERY_SIZE));
        grid?.addEventListener('wheel', event =>
        {
            if (!event.ctrlKey && !event.metaKey || event.defaultPrevented)
            {
                return;
            }
            const delta = event.deltaY || event.deltaX || 0;
            if (!Number.isFinite(delta) || delta === 0)
            {
                return;
            }
            const units = event.deltaMode === 1
                ? 16
                : event.deltaMode === 2
                ? grid.clientHeight || 800
                : 1;
            const pixels = Math.max(-240, Math.min(240, delta * units));
            const target = Math.max(
                MIN_GALLERY_SIZE,
                Math.min(MAX_GALLERY_SIZE, wheelTargets[kind] * Math.exp(-pixels * .002)),
            );
            const next = normalizedSize(target);
            // The gesture belongs to this gallery even at a limit; prevent native
            // browser page zoom while the pointer is over its grid.
            event.preventDefault();
            if (next !== sizes[kind])
            {
                apply(kind, next, anchorFor(grid, event));
            }
            wheelTargets[kind] = target;
        }, { passive: false });
        apply(kind, sizes[kind]);
    }
    return {
        setSize: (kind, value) => apply(kind, value),
        getSize: kind =>
        {
            checkKind(kind);
            return sizes[kind];
        },
        reset: kind => apply(kind, DEFAULT_GALLERY_SIZE),
    };
}
