// Draws the whole dock from the panels store: the three docks, the floating windows and the
// gallery well. Store changes ask for a paint; many in a row draw once. A change that only
// opens or closes a flyout just toggles classes, so the slide keeps its transition.
import render from '../config/panelsRender.json' with { type: 'json' };
import workspace from '../config/workspace.json' with { type: 'json' };
import { ConfigureKit } from '../kit/kitHost.js';
import { ApplyFlyoutClasses } from './panelsEdge.js';
import { RenderFloats } from './panelsFloatWindows.js';
import { PanelsHooks, RunPanelsHook } from './panelsHooks.js';
import { RenderNode } from './panelsNode.js';
import { CaptureRedrawState, RestoreRedrawState } from './panelsRedrawKeep.js';
import { NormalizeLayout } from './panelsNormalize.js';
import { InstallPanelsPersist, StartPanels } from './panelsPersist.js';
import { RenderWell } from './panelsWell.js';
import { RenderZones } from './panelsZones.js';
import {
    RenderPanelsNow,
    RequestPanelsRender,
    SetPanelsRenderer,
} from './panelsSchedule.js';
import {
    GetFloatMax,
    GetFlyout,
    GetFoldedKeys,
    GetGroupPinned,
    GetPanels,
    GetWellPinned,
    GetZoneFit,
    IsFolded,
    MutatePanels,
    SetFolded,
    Subscribe,
} from './panelsStore.js';
import { TabRevision } from './panelsTabState.js';

let lastDrawn = null;

function frameElement()
{
    return globalThis.document?.getElementById(workspace.frameId);
}

// Everything a full paint reads, except which flyout is open (that has its own fast path).
function drawnSignature()
{
    return JSON.stringify([
        GetPanels(),
        GetZoneFit(),
        GetFoldedKeys(),
        GetWellPinned(),
        GetGroupPinned(),
        GetFloatMax(),
        GetFlyout().tab,
        TabRevision(),
    ]);
}

function paintFull(frame)
{
    RunPanelsHook(PanelsHooks.beforeDraw, frame);
    RenderZones();
    const body = document.getElementById(render.ids.body);
    frame.style.setProperty(render.cssVars.bodyTop, `${body.offsetTop}${render.pixelUnit}`);
    RenderFloats();
    RenderWell();
    RunPanelsHook(PanelsHooks.panelsDrawn, frame);
}

/** Draws the dock now (a flyout-only change just toggles classes). */
export function RenderPanels()
{
    const frame = frameElement();
    if (!frame)
    {
        return;
    }
    const signature = drawnSignature();
    if (signature === lastDrawn)
    {
        ApplyFlyoutClasses(frame);
        return;
    }
    lastDrawn = signature;
    paintFull(frame);
    ApplyFlyoutClasses(frame);
}

// The kit folds its section labels through this set; here it reads and writes the store.
function storeFoldedKeys()
{
    return {
        has: (key) => IsFolded(key),
        add: (key) => SetFolded(key, true),
        delete: (key) => SetFolded(key, false),
    };
}

/** Draws everything again, even when nothing changed (after handlers were installed). */
export function RedrawPanels()
{
    lastDrawn = null;
    RenderPanelsNow();
}

function drawnNodeOf(frame, id)
{
    return [...frame.querySelectorAll(render.selectors.anyNode)]
        .find((node) => node.dataset[render.dataKeys.node] === id);
}

// The floating window a node is the root of, so its window chrome (in the node's head) can be
// put back after the node is replaced; null when the node is not a floating window's root.
function floatWindowOf(node, id)
{
    return GetPanels().floats?.[id]
        ? node.parentElement
        : null;
}

/**
 * Draws one pane's node again in place, leaving every other pane alone (so a hosted body such as
 * the game frame is never detached). Returns false when the node is not on the page.
 */
export function RedrawNode(id)
{
    const frame = frameElement();
    const drawn = frame && drawnNodeOf(frame, id);
    // A flyout draws its node with its own overrides (unfolded, flyout class); redraw it whole.
    if (drawn?.closest(render.selectors.flyoutRoot))
    {
        return false;
    }
    if (drawn)
    {
        RunPanelsHook(PanelsHooks.beforeDraw, drawn);
    }
    const fresh = drawn && RenderNode(id);
    if (!fresh)
    {
        return false;
    }
    fresh.style.flex = drawn.style.flex;
    const floatWindow = floatWindowOf(drawn, id);
    const kept = CaptureRedrawState(drawn, globalThis.document?.activeElement);
    drawn.replaceWith(fresh);
    RestoreRedrawState(fresh, kept);
    if (floatWindow)
    {
        RunPanelsHook(PanelsHooks.floatDrawn, floatWindow, id);
    }
    RunPanelsHook(PanelsHooks.panelsDrawn, frame);
    return true;
}

/** Starts the dock: tidies the panels, draws them and redraws on every store change. */
export function InitPanels()
{
    ConfigureKit({ foldedKeys: storeFoldedKeys() });
    StartPanels();
    MutatePanels(NormalizeLayout);
    SetPanelsRenderer(RenderPanels);
    Subscribe(RequestPanelsRender);
    InstallPanelsPersist();
    RenderPanelsNow();
}
