// The workspace's one tooltip. It shows the text of any element with a title (or the kit's
// data-ws-tip) after a short hover or on focus, placed by tooltipPlace.js so it never covers the
// control. While it shows, the title moves to a data attribute and comes back when it hides, so
// screen readers and the browser's own tip keep working everywhere else. It listens on the window
// in the capture phase so it takes a title before the game's tooltip service adopts it, which
// would show a second, differently placed tip.
import tooltip from '../config/tooltip.json' with { type: 'json' };
import {
    DomAttr,
    DomEvent,
    KeyName,
} from '../../kit/dom.js';
import { El, Pixels } from './el.js';
import { PlaceBesideMenu, PlaceTip } from './tooltipPlace.js';

const { attributes, selectors, classes } = tooltip;
const TOUCH_POINTER = 'touch';
const NO_TEXT = '';
const NO_OFFSET = 0;
const state = {
    target: null,
    held: [],
    timer: null,
    tipElement: null,
    installed: false,
    pointer: null,
};

function targetOf(node)
{
    if (!node || !node.closest)
    {
        return null;
    }
    return node.closest(selectors.target);
}

function textOf(target)
{
    return target.getAttribute(attributes.tip)
        || target.getAttribute(attributes.savedTitle)
        || target.getAttribute(attributes.title)
        || NO_TEXT;
}

function takeTitle(target)
{
    const title = target.getAttribute(attributes.title);
    if (title === null)
    {
        return;
    }
    target.setAttribute(attributes.savedTitle, title);
    target.removeAttribute(attributes.title);
}

/** Takes the title of the target and of every ancestor, so the game's tooltip adopts none. */
function holdTitles(target)
{
    for (let node = target; node; node = node.parentElement)
    {
        if (node.getAttribute(attributes.title) !== null)
        {
            takeTitle(node);
            state.held.push(node);
        }
    }
}

function giveTitlesBack()
{
    state.held.forEach(giveTitleBack);
    state.held = [];
}

function giveTitleBack(target)
{
    const saved = target.getAttribute(attributes.savedTitle);
    if (saved === null)
    {
        return;
    }
    if (target.getAttribute(attributes.title) === null)
    {
        target.setAttribute(attributes.title, saved);
    }
    target.removeAttribute(attributes.savedTitle);
}

function tipElement()
{
    if (state.tipElement)
    {
        return state.tipElement;
    }
    const element = El(tooltip.tag, classes.tip);
    element.setAttribute(DomAttr.role, tooltip.role);
    element.style.maxWidth = Pixels(tooltip.maxWidthPx);
    document.body.append(element);
    state.tipElement = element;
    return element;
}

function viewportSize()
{
    return {
        width: document.documentElement.clientWidth,
        height: document.documentElement.clientHeight,
    };
}

function placementFor(target, size)
{
    const anchor = target.getBoundingClientRect();
    const menu = target.closest(selectors.menu);
    if (menu)
    {
        return PlaceBesideMenu(anchor, menu.getBoundingClientRect(), size, viewportSize(), tooltip);
    }
    return PlaceTip(anchor, size, viewportSize(), tooltip);
}

function isOverOtherMenu(target)
{
    const openMenu = document.querySelector(selectors.menu);
    return openMenu !== null && target.closest(selectors.menu) === null;
}

function hideTip()
{
    clearTimeout(state.timer);
    state.timer = null;
    if (state.tipElement)
    {
        state.tipElement.classList.remove(classes.visible);
    }
}

function endTip()
{
    hideTip();
    giveTitlesBack();
    state.target = null;
}

/** A re-render can replace the hovered element; the one now under the pointer takes over. */
function liveTarget()
{
    const { target, pointer } = state;
    if (target && target.isConnected)
    {
        return target;
    }
    if (!pointer)
    {
        return null;
    }
    const found = targetOf(document.elementFromPoint(pointer.x, pointer.y));
    if (found)
    {
        holdTitles(found);
        state.target = found;
    }
    return found;
}

// A modal dialog sits in the browser's top layer, above any z-index, so the tip moves into it;
// it is appended last each time so lists opened later inside the same host stay beneath it.
function hostTipBeside(element, target)
{
    const host = target.closest(selectors.modalHost) ?? document.body;
    if (host.lastElementChild !== element)
    {
        host.append(element);
    }
}

function showTip()
{
    const target = liveTarget();
    if (!target || !textOf(target) || isOverOtherMenu(target))
    {
        return;
    }
    const element = tipElement();
    hostTipBeside(element, target);
    element.textContent = textOf(target);
    element.style.left = Pixels(NO_OFFSET);
    element.style.top = Pixels(NO_OFFSET);
    const box = element.getBoundingClientRect();
    const place = placementFor(target, box);
    element.style.left = Pixels(place.left);
    element.style.top = Pixels(place.top);
    element.classList.add(classes.visible);
}

function beginTip(target)
{
    if (target === state.target || !textOf(target))
    {
        return;
    }
    endTip();
    state.target = target;
    holdTitles(target);
    state.timer = setTimeout(showTip, tooltip.delayMs);
}

function onPointerOver(event)
{
    if (event.pointerType === TOUCH_POINTER)
    {
        return;
    }
    state.pointer = {
        x: event.clientX,
        y: event.clientY,
    };
    const target = targetOf(event.target);
    if (!target)
    {
        endTip();
        return;
    }
    beginTip(target);
}

function onPointerOut(event)
{
    const stillInside = state.target && state.target.contains(event.relatedTarget);
    if (!stillInside)
    {
        endTip();
    }
}

function onFocusIn(event)
{
    const target = targetOf(event.target);
    if (target)
    {
        beginTip(target);
    }
}

function onKeyDown(event)
{
    if (event.key === KeyName.Escape)
    {
        endTip();
    }
}

/** Installs the one tooltip for the page: hover and focus show it; press, scroll and Esc hide it. */
export function InstallTooltip()
{
    if (state.installed || typeof document === 'undefined')
    {
        return false;
    }
    state.installed = true;
    window.addEventListener(DomEvent.PointerOver, onPointerOver, true);
    window.addEventListener(DomEvent.FocusIn, onFocusIn, true);
    document.addEventListener(DomEvent.PointerOut, onPointerOut);
    document.addEventListener(DomEvent.FocusOut, endTip);
    document.addEventListener(DomEvent.PointerDown, endTip, true);
    document.addEventListener(DomEvent.Scroll, endTip, true);
    document.addEventListener(DomEvent.Wheel, endTip, true);
    document.addEventListener(DomEvent.KeyDown, onKeyDown, true);
    return true;
}
