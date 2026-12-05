// Starts the movable toolbars: marks the trays, draws the bars after every dock paint and
// again when the window crosses the phone width.
import rowB from '../config/rowB.json' with { type: 'json' };
import workspace from '../config/workspace.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import { GetPanels } from '../panels/panelsStore.js';
import { PhoneMediaQuery } from '../responsive/phoneLayout.js';
import { InstallToolbarDrag } from './toolbarsDrag.js';
import { InstallToolbarsMenu } from './toolbarsMenu.js';
import {
    DrawToolbars,
    ParkBarsIn,
    RefitFloats,
} from './toolbarsRender.js';

const { toolbars } = rowB;
const { classes, edges, topEdge, verticalEdges, trayIds } = toolbars;
let installed = false;
let phoneQuery = null;
let refitQueued = false;

function frameElement()
{
    return document.getElementById(workspace.frameId);
}

function isPhone()
{
    return Boolean(phoneQuery?.matches);
}

function markTrays()
{
    edges.forEach(edge =>
    {
        const id = edge === topEdge
            ? rowB.ids.toolbar
            : trayIds[edge];
        const tray = document.getElementById(id);
        tray?.classList.add(classes.tray, classes.edgePrefix + edge);
        tray?.classList.toggle(classes.vertical, verticalEdges.includes(edge));
    });
}

function draw(force)
{
    const frame = frameElement();
    if (frame)
    {
        DrawToolbars(frame, GetPanels().toolbars, isPhone(), force);
    }
}

// Many resize callbacks in one frame (a window drag) refit the floats once.
function queueRefit()
{
    if (refitQueued)
    {
        return;
    }
    refitQueued = true;
    requestAnimationFrame(() =>
    {
        refitQueued = false;
        RefitFloats();
    });
}

function observeFrameSize()
{
    const frame = frameElement();
    if (!frame || !globalThis.ResizeObserver)
    {
        return;
    }
    new ResizeObserver(queueRefit).observe(frame);
}

/** Keeps the bars Row B built where the panels' placement says. */
export function InstallToolbars()
{
    if (installed)
    {
        return;
    }
    installed = true;
    phoneQuery = window.matchMedia(PhoneMediaQuery());
    markTrays();
    InstallToolbarDrag();
    InstallToolbarsMenu();
    OnPanelsHook(PanelsHooks.beforeDraw, ParkBarsIn);
    OnPanelsHook(PanelsHooks.panelsDrawn, () => draw(false));
    phoneQuery.addEventListener(DomEvent.Change, () => draw(true));
    observeFrameSize();
    draw(true);
}
