// Moveable on the selected box part (the Rules text box) of a Card preview face. Moveable does the
// handles, move, resize and bounds; the part is written once, via the part frame API, on release.
import {
    FaceElementOf,
    OnFaceSelectionChange,
    ParentPartOf,
    SelectedFaceParts,
    SuspendFaceHover,
} from './faceSelection.js';
import {
    BeginContentGesture,
    CancelContentGesture,
    EndContentGesture,
    GestureLabel,
} from './contentUndo.js';
import { BoxDriver, BoxLayerOf, CommitBoxRect } from './faceHandles/boxDriver.js';
import { SetFitFrozen } from './fitFreeze.js';
import { OnLayoutChange, WatchElements } from './overlayNodes.js';
import { LoadVendor } from './vendorLoader.js';
import config from './faceMoveable.json' with { type: 'json' };

let moveable = null;
let creating = null;
let session = null;
let entry = null;
const owner = Symbol(config.library);

function pixels(value)
{
    return config.px.replace(config.valueToken, value);
}

function selectedBox()
{
    const [only, ...others] = SelectedFaceParts();
    if (!only || others.length)
    {
        return null;
    }
    const owner = BoxDriver.Handles(only)
        ? only
        : ParentPartOf(only);
    const element = owner && BoxDriver.Handles(owner)
        ? FaceElementOf(owner)
        : null;
    return element
        ? { entry: owner, layer: BoxLayerOf(element, owner) }
        : null;
}

/** The rectangle of the box Moveable holds for the selection, or null when it holds none. */
export function MoveableHostRect()
{
    return selectedBox()?.layer.getBoundingClientRect() ?? null;
}

function boundsOf(layer)
{
    const face = layer.closest(config.faceSelector).getBoundingClientRect();
    return {
        left: face.left,
        top: face.top,
        right: face.right,
        bottom: face.bottom,
    };
}

function guidelinesOf(layer)
{
    const face = layer.closest(config.faceSelector);
    return [...face.querySelectorAll(config.guidelineSelector)].filter((other) => other !== layer);
}

function saveStyles(layer)
{
    return Object.fromEntries(config.styleKeys.map((key) => [key, layer.style[key]]));
}

function restoreStyles(layer, saved)
{
    Object.assign(layer.style, saved);
}

function begin(event, action)
{
    const layer = event.target;
    session = {
        action,
        layer,
        entry,
        saved: saveStyles(layer),
        start: layer.getBoundingClientRect(),
    };
    SuspendFaceHover(true);
    SetFitFrozen(true);
    BeginContentGesture(GestureLabel(action, [entry.partId]));
}

// Moveable's drag area collapses after a gesture, so a new instance serves the next one.
function rebuild()
{
    moveable?.destroy();
    moveable = null;
    sync();
}

async function finish(cancelled)
{
    const done = session;
    session = null;
    if (!done)
    {
        return;
    }
    if (cancelled)
    {
        restoreStyles(done.layer, done.saved);
        CancelContentGesture();
    }
    else
    {
        const end = done.layer.getBoundingClientRect();
        const face = done.layer.closest(config.faceSelector);
        await CommitBoxRect(done.entry, face, done.start, end);
    }
    EndContentGesture();
    SetFitFrozen(false);
    SuspendFaceHover(false);
    rebuild();
}

function onKey(event)
{
    if (event.key === config.cancelKey && session)
    {
        moveable.stopDrag();
        finish(true);
    }
}

function optionsFor(layer)
{
    return {
        ...config.options,
        target: layer,
        container: document.body,
        bounds: boundsOf(layer),
        elementGuidelines: guidelinesOf(layer),
        minWidth: config.minSizePx,
        minHeight: config.minSizePx,
    };
}

function bindEvents(instance)
{
    instance.on('dragStart', (event) => begin(event, config.actions.move));
    instance.on('drag', (event) =>
    {
        event.target.style.transform = event.transform;
    });
    instance.on('dragEnd', (event) => finish(event.isDrag === false || !session));
    instance.on('resizeStart', (event) =>
    {
        begin(event, config.actions.resize);
        if (event.inputEvent?.altKey)
        {
            event.setFixedDirection(config.centre);
        }
    });
    instance.on('resize', (event) =>
    {
        Object.assign(event.target.style, {
            width: pixels(event.width),
            height: pixels(event.height),
            transform: event.drag.transform,
        });
    });
    instance.on('resizeEnd', () => finish(false));
}

async function sync()
{
    const box = selectedBox();
    if (!box)
    {
        moveable?.destroy();
        moveable = null;
        WatchElements(owner, []);
        return;
    }
    entry = box.entry;
    if (moveable && !session && moveable.target !== box.layer)
    {
        moveable.destroy();
        moveable = null;
    }
    if (moveable && !session)
    {
        moveable.updateRect();
        WatchElements(owner, [box.layer]);
        return;
    }
    if (moveable || creating)
    {
        return;
    }
    creating = LoadVendor(config.library);
    const Library = await creating;
    creating = null;
    moveable = new Library(document.body, optionsFor(selectedBox()?.layer ?? box.layer));
    bindEvents(moveable);
    WatchElements(owner, [box.layer]);
}

/** Starts Moveable on the selected box part; later calls do nothing more. */
export function InstallFaceMoveable()
{
    OnFaceSelectionChange(() => sync());
    OnLayoutChange(() => sync());
    document.addEventListener(config.keyEvent, onKey, true);
}
