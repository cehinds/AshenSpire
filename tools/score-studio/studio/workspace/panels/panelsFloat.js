// Floating windows: the Full screen and Dock buttons in a window's head, raising a window when it
// is pressed, and keeping its stored size in step with the size the user resizes it to.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El } from '../kit/el.js';
import { MakeComponent } from '../kit/components.js';
import { OnPanelsHook, PanelsHooks } from './panelsHooks.js';
import { DockBack } from './panelsModelMove.js';
import {
    GetFloatMax,
    GetPanels,
    MutatePanels,
    SetFloatMax,
} from './panelsStore.js';

const {
    classes,
    selectors,
    events,
    glyphs,
    floatChrome,
} = dragConfig;
const TEXT_PREFIX = 'workspacePanels.interaction.';
const PIN_COMPONENT = 'pin';
const TAG_SPAN = 'span';
const TAG_BUTTON = 'button';
const ORDER_PROPERTY = '--float-order';
const ZERO = 0;
const ONE = 1;

function text(key)
{
    return StudioText(`${TEXT_PREFIX}${key}`);
}

/**
 * Records the size a floating window was resized to. A measured size is not a layout change, so
 * it is written without telling the store's listeners (a redraw would rebuild the window).
 */
export function StoreFloatSize(panels, id, box, maximized)
{
    const stored = panels.floats[id];
    if (!stored || !box.width || maximized)
    {
        return false;
    }
    stored.w = Math.round(box.width);
    stored.h = Math.round(box.height);
    return true;
}

function fullScreenButton(id)
{
    const maximized = GetFloatMax() === id;
    const button = El(
        TAG_BUTTON,
        classes.floatButton,
        maximized
            ? glyphs.restore
            : glyphs.fullScreen,
    );
    button.title = text(maximized
        ? 'floatRestore'
        : 'floatFullScreen');
    button.addEventListener(events.click, (event) =>
    {
        event.stopPropagation();
        SetFloatMax(maximized
            ? null
            : id);
    });
    return button;
}

function dockBackButton(id)
{
    const button = MakeComponent(PIN_COMPONENT);
    button.title = text('floatDock');
    button.addEventListener(events.click, (event) =>
    {
        event.stopPropagation();
        if (GetFloatMax() === id)
        {
            SetFloatMax(null);
        }
        MutatePanels((panels) => DockBack(panels, id));
    });
    return button;
}

/** The Full screen and Dock buttons of a floating window's head. */
export function FloatControls(id)
{
    const group = El(TAG_SPAN, classes.floatControls);
    group.append(fullScreenButton(id), dockBackButton(id));
    return group;
}

function observeSize(floatElement, id)
{
    if (typeof ResizeObserver === 'undefined')
    {
        return;
    }
    new ResizeObserver(() =>
    {
        const box = floatElement.getBoundingClientRect();
        const maximized = floatElement.classList.contains(classes.maximized);
        StoreFloatSize(GetPanels(), id, box, maximized);
    }).observe(floatElement);
}

/** The windows in stacking order after one is pressed: it goes last, the others keep order. */
export function RaisedOrder(windows, pressed)
{
    return [...windows.filter((item) => item !== pressed), pressed];
}

function stackingOf(floatElement)
{
    return Number(floatElement.style.getPropertyValue(ORDER_PROPERTY)) || ZERO;
}

// Raised by z-index, not by moving the node: moving it mid-press would cancel the click.
function raiseOnPress(floatElement)
{
    floatElement.addEventListener(events.pointerDown, () =>
    {
        const layer = floatElement.parentNode;
        if (!layer)
        {
            return;
        }
        const windows = [...layer.children].sort((a, b) => stackingOf(a) - stackingOf(b));
        RaisedOrder(windows, floatElement).forEach((item, index) =>
        {
            item.style.setProperty(ORDER_PROPERTY, String(index + ONE));
        });
    });
}

function drawFloat(floatElement, nodeId)
{
    floatElement.classList.toggle(classes.maximized, GetFloatMax() === nodeId);
    const head = floatElement.querySelector(selectors.floatHead);
    if (head)
    {
        head.append(FloatControls(nodeId));
    }
    // A node redraw runs this again on the same window; its listeners are added once.
    if (floatElement.dataset[floatChrome.dataKey])
    {
        return;
    }
    floatElement.dataset[floatChrome.dataKey] = floatChrome.onValue;
    raiseOnPress(floatElement);
    observeSize(floatElement, nodeId);
}

/** Registers the floating window chrome on the renderer's hook; returns the remover. */
export function InstallFloats()
{
    return OnPanelsHook(PanelsHooks.floatDrawn, drawFloat);
}
