// The floating windows: one window per floating pane, at its rect. Their controls, dragging and
// resizing are added by the float handlers on the floatDrawn hook.
import render from '../config/panelsRender.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { PanelsHooks, RunPanelsHook } from './panelsHooks.js';
import { RenderNode } from './panelsNode.js';
import { GetFloatMax, GetPanels } from './panelsStore.js';
import { DomTag } from '../../kit/dom.js';

const { classes, dataKeys, ids } = render;

function pixels(value)
{
    return `${value}${render.pixelUnit}`;
}

function floatWindow(id, rect)
{
    const node = RenderNode(id);
    if (!node)
    {
        return null;
    }
    const win = El(DomTag.Div, classes.floatWindow);
    win.dataset[dataKeys.float] = id;
    Object.assign(win.style, {
        left: pixels(rect.x),
        top: pixels(rect.y),
        width: pixels(rect.w),
        height: pixels(rect.h),
    });
    win.append(node);
    win.classList.toggle(classes.maximized, GetFloatMax() === id);
    return win;
}

/** Draws every floating window into the floats layer. */
export function RenderFloats()
{
    const layer = document.getElementById(ids.floats);
    layer.replaceChildren();
    Object.entries(GetPanels().floats).forEach(([id, rect]) =>
    {
        const win = floatWindow(id, rect);
        if (!win)
        {
            return;
        }
        layer.append(win);
        RunPanelsHook(PanelsHooks.floatDrawn, win, id);
    });
}
