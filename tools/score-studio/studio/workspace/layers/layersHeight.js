// The panel's list height: set as a style variable on its root, dragged from a handle under the
// list, and kept in the browser so the next session opens at the same size.
import config from './layers.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';

const { geometry, events, classes } = config;

function clamp(height)
{
    return Math.min(Math.max(height, geometry.minHeightPx), geometry.maxHeightPx);
}

/** The kept height, else the default. */
export function HeightOf()
{
    const kept = Number(globalThis.localStorage?.getItem(geometry.heightKey));
    return Number.isFinite(kept) && kept > 0
        ? clamp(kept)
        : geometry.heightPx;
}

/** Puts the row, indent and list sizes on a root as style variables. */
export function StyleRoot(root, height)
{
    const px = (value) => `${value}${config.units.pixel}`;
    root.style.setProperty(geometry.rowVar, px(geometry.rowHeightPx));
    root.style.setProperty(geometry.indentVar, px(geometry.indentPx));
    root.style.setProperty(geometry.heightVar, px(height));
}

/** The handle under the list: dragging it changes the height of every panel's list. */
export function ResizeHandle(root)
{
    const handle = El(DomTag.Div, classes.resize);
    handle.addEventListener(events.pointerdown, (event) =>
    {
        const startY = event.clientY;
        const startHeight = root.querySelector(`.${classes.list.split(' ').at(-1)}`).offsetHeight;
        handle.setPointerCapture(event.pointerId);
        const move = (moved) => StyleRoot(root, clamp(startHeight + moved.clientY - startY));
        const stop = () =>
        {
            handle.removeEventListener(events.pointermove, move);
            handle.removeEventListener(events.pointerup, stop);
            const height = parseFloat(root.style.getPropertyValue(geometry.heightVar));
            globalThis.localStorage?.setItem(geometry.heightKey, String(height));
        };
        handle.addEventListener(events.pointermove, move);
        handle.addEventListener(events.pointerup, stop);
    });
    return handle;
}
