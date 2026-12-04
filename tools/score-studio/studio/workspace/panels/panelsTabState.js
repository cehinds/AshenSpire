// Small per-session tab memory the store does not hold: the color of a tab and the document tabs
// that were closed (for Reopen). Not saved with a layout.
import render from '../config/panelsRender.json' with { type: 'json' };
import { RequestPanelsRender } from './panelsSchedule.js';

const NO_COLOR_ID = render.tabColors[0].id;
const colors = {};
let closedWellTabs = [];
let tabDragging = false;
let revision = 0;

/** Changes whenever a tab color does, so the renderer knows to paint again. */
export function TabRevision()
{
    return revision;
}

/** True while an edge tab is being dragged: hover and flyout timers stand still. */
export function IsTabDragging()
{
    return tabDragging;
}

export function SetTabDragging(dragging)
{
    tabDragging = dragging;
}

/** The color definition of a tab key, or undefined when it has none. */
export function TabColorOf(key)
{
    const id = colors[key];
    return render.tabColors.find((color) => color.id === id && color.hex);
}

/** The id of a tab key's color; the 'none' id when it has none. */
export function TabColorId(key)
{
    return colors[key] ?? NO_COLOR_ID;
}

/** Sets the color of a tab key and asks for a paint. */
export function SetTabColor(key, id)
{
    revision += 1;
    if (id === NO_COLOR_ID)
    {
        delete colors[key];
    }
    else
    {
        colors[key] = id;
    }
    RequestPanelsRender();
}

/** Remembers a closed document tab, newest first. */
export function RememberClosedWellTab(id)
{
    closedWellTabs = [id, ...closedWellTabs.filter((item) => item !== id)];
}

/** The most recently closed document tab, taken off the list; undefined when none. */
export function TakeClosedWellTab()
{
    return closedWellTabs.shift();
}

export function HasClosedWellTabs()
{
    return closedWellTabs.length > 0;
}
