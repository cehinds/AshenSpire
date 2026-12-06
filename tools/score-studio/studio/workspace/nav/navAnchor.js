// Where a navigation menu or popup opens: where the pointer last was, else at the tile, else the
// middle of the frame. Remembers the pointer so a key press has a place too.
import nav from '../config/nav.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';
import { KitFrame } from '../kit/kitHost.js';

const POINTER_EVENTS = [DomEvent.Click, 'contextmenu', 'pointerdown'];
const NO_BOX = 0;
const HALF = 2;
const pointer = {
    x: null,
    y: null,
};
let watching = false;

function remember(event)
{
    pointer.x = event.clientX;
    pointer.y = event.clientY;
}

/** Starts remembering the pointer position (safe to call again). */
export function WatchPointer()
{
    if (watching)
    {
        return;
    }
    watching = true;
    POINTER_EVENTS.forEach(type => document.addEventListener(type, remember, true));
}

function boxAt(x, y)
{
    return {
        top: y,
        bottom: y,
        left: x,
        right: x,
        width: NO_BOX,
        height: NO_BOX,
    };
}

function frameCentre()
{
    const frame = KitFrame().getBoundingClientRect();
    return boxAt(frame.left + frame.width / HALF, frame.top + frame.height / HALF);
}

function boxOf(tile)
{
    if (pointer.x !== null)
    {
        return boxAt(pointer.x, pointer.y);
    }
    return tile?.isConnected
        ? tile.getBoundingClientRect()
        : frameCentre();
}

/**
 * What a popup or menu is placed under, shaped like a menu's anchor: where the pointer last was
 * (the menu entry just pressed), else the tile, else the middle of the frame.
 */
export function NavAnchor(tile)
{
    return {
        id: nav.menu.anchorId,
        textContent: '',
        getAttribute: () => null,
        getBoundingClientRect: () => boxOf(tile),
    };
}
