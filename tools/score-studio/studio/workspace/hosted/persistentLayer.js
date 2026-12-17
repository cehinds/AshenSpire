// A hosted element that is never re-parented: it sits in one layer on the page and is placed over
// the slot (a pane body) that shows it. A slot that is gone or hidden hides it; it never unloads.
import hosted from '../config/hosted.json' with { type: 'json' };
import { MoveInto } from './moveInto.js';
import { DomTag } from '../../kit/dom.js';

const { persistent } = hosted;
const seats = new Map();
let layer = null;
let scheduled = false;
let burstUntil = 0;
let wired = false;

function ensureLayer()
{
    if (layer?.isConnected)
    {
        return layer;
    }
    layer = document.createElement(DomTag.Div);
    layer.id = persistent.layerId;
    layer.style.display = 'contents';
    document.body.append(layer);
    return layer;
}

// The outermost stacked ancestor is what competes with the layer, which sits at the page's top.
function stackedValue(slot)
{
    let found = persistent.baseZ;
    for (let node = slot; node && node !== document.body; node = node.parentElement)
    {
        const style = getComputedStyle(node);
        const value = Number.parseInt(style.zIndex, persistent.radix);
        if (
            style.position !== persistent.unstackedPosition && style.zIndex !== persistent.autoZ
            && !Number.isNaN(value)
        )
        {
            found = value;
        }
    }
    return found;
}

function clipsOverflow(style)
{
    return persistent.overflowProperties.some((property) =>
        persistent.clipOverflows.includes(style[property])
    );
}

// The part of the slot that no scrolling or clipping ancestor cuts off, or null when none is left.
function visibleRect(slot, full)
{
    const visible = {
        left: full.left,
        top: full.top,
        right: full.right,
        bottom: full.bottom,
    };
    for (let node = slot.parentElement; node && node !== document.body; node = node.parentElement)
    {
        if (!clipsOverflow(getComputedStyle(node)))
        {
            continue;
        }
        const box = node.getBoundingClientRect();
        visible.left = Math.max(visible.left, box.left);
        visible.top = Math.max(visible.top, box.top);
        visible.right = Math.min(visible.right, box.right);
        visible.bottom = Math.min(visible.bottom, box.bottom);
    }
    return visible.right > visible.left && visible.bottom > visible.top
        ? visible
        : null;
}

function clipPath(full, visible)
{
    const { px } = persistent;
    const edges = {
        top: visible.top - full.top,
        right: full.right - visible.right,
        bottom: full.bottom - visible.bottom,
        left: visible.left - full.left,
    };
    return Object.entries(edges).reduce(
        (text, [edge, value]) => text.replace(`{${edge}}`, `${value}${px}`),
        persistent.clipFormat,
    );
}

function setBox(element, full, visible, slot)
{
    const { px, box } = persistent;
    const values = [
        [box.left, `${full.left}${px}`],
        [box.top, `${full.top}${px}`],
        [box.width, `${full.width}${px}`],
        [box.height, `${full.height}${px}`],
        [box.zIndex, String(stackedValue(slot))],
        [box.clip, clipPath(full, visible)],
    ];
    values.forEach(([property, value]) =>
    {
        element.style.setProperty(property, value, hosted.important);
    });
}

function setHidden(element, isHidden)
{
    element.classList.toggle(persistent.hiddenClass, isHidden);
}

function placeSeat(element, slot)
{
    const shown = slot?.isConnected && slot.checkVisibility?.();
    const full = shown
        ? slot.getBoundingClientRect()
        : null;
    const visible = full && visibleRect(slot, full);
    setHidden(element, !visible);
    if (visible)
    {
        setBox(element, full, visible, slot);
    }
}

function update()
{
    scheduled = false;
    seats.forEach((slot, element) => placeSeat(element, slot));
    if (performance.now() < burstUntil)
    {
        schedule();
    }
}

function schedule()
{
    if (scheduled)
    {
        return;
    }
    scheduled = true;
    requestAnimationFrame(update);
}

function onLayoutChange()
{
    burstUntil = performance.now() + persistent.burstMs;
    schedule();
}

function onMutations(records)
{
    if (records.some((record) => !layer?.contains(record.target)))
    {
        schedule();
    }
}

function wireOnce()
{
    if (wired)
    {
        return;
    }
    wired = true;
    const { observe } = persistent;
    observe.windowEvents.forEach((name) => window.addEventListener(name, onLayoutChange, true));
    observe.documentEvents.forEach((name) => document.addEventListener(name, onLayoutChange, true));
    new MutationObserver(onMutations).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: observe.attributes,
    });
}

/** Puts the element in the layer (if it is not there) and places it over the slot. */
export function SeatPersistent(element, slot)
{
    const parent = ensureLayer();
    if (element.parentNode !== parent)
    {
        MoveInto(parent, element);
    }
    element.classList.add(persistent.hostClass);
    element.setAttribute(persistent.attribute, '');
    seats.set(element, slot);
    wireOnce();
    onLayoutChange();
}

/** Hides the element; it stays in the layer so its frame keeps running. */
export function UnseatPersistent(element)
{
    seats.delete(element);
    setHidden(element, true);
}

/** True when the element lives in the layer. */
export function IsPersistent(element)
{
    return Boolean(layer) && element.parentNode === layer;
}

/** The slot the element sits over, or null. */
export function SlotOf(element)
{
    return seats.get(element) ?? null;
}
