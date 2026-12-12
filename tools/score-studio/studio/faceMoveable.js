// Moveable on the selected parts of a Card preview face. Moveable does the handles, move, resize,
// scale and bounds; each part is written once on release, through its driver (partCommit.js).
import {
    AllFaceParts,
    SelectPartAtPointer,
    OnFaceSelectionChange,
    SuspendFaceHover,
} from './faceSelection.js';
import {
    BeginContentGesture,
    CancelContentGesture,
    EndContentGesture,
    GestureLabel,
} from './contentUndo.js';
import { CanResize } from './faceHandles/drivers.js';
import { CommitPartRect } from './faceHandles/partCommit.js';
import { MoveTargets } from './faceMoveable/targets.js';
import { SetFitFrozen } from './fitFreeze.js';
import { OnLayoutChange, WatchElements } from './overlayNodes.js';
import { LoadVendor } from './vendorLoader.js';
import { OnSnapChange, SnapSettings } from '../engineAdapter.js';
import { GridDelta } from './faceMoveable/gridSnap.js';
import config from './faceMoveable.json' with { type: 'json' };

let moveable = null;
let creating = null;
let session = null;
let held = [];
const owner = Symbol(config.library);

function pixels(value)
{
    return config.px.replace(config.valueToken, value);
}

function sameElements(items)
{
    return items.length === held.length
        && items.every((item, index) => item.element === held[index].element);
}

function elementsOf(items)
{
    return items.map((item) => item.element);
}

function boundsOf(face)
{
    const { left, top, right, bottom } = face.getBoundingClientRect();
    return {
        left,
        top,
        right,
        bottom,
    };
}

// Other layers and parts on the face, except the ones that hold or sit inside the target.
function guidelinesOf(face, targets)
{
    const parts = AllFaceParts().map((part) => part.selector);
    const selector = [config.guidelineSelector, ...parts].join(config.selectorJoiner);
    return [...face.querySelectorAll(selector)].filter((other) => targets
        .every((target) => !other.contains(target) && !target.contains(other)));
}

function saveStyles(element)
{
    return Object.fromEntries(config.styleKeys.map((key) => [key, element.style[key]]));
}

function begin(action)
{
    session = {
        action,
        items: held.map((item) => ({
            ...item,
            saved: saveStyles(item.element),
            start: item.element.getBoundingClientRect(),
        })),
    };
    SuspendFaceHover(true);
    SetFitFrozen(true);
    BeginContentGesture(GestureLabel(action, session.items.map((item) => item.entry.partId)));
}

// Moveable's drag area collapses after a gesture, so a new instance serves the next one.
function rebuild()
{
    moveable?.destroy();
    moveable = null;
    sync();
}

async function commit(done)
{
    const ids = done.items.map((item) => item.entry.partId);
    const action = done.action === config.actions.move
        ? config.actions.move
        : config.actions.scale;
    for (const item of done.items)
    {
        await CommitPartRect(item, action, ids);
    }
}

// A part drawn again in place keeps Moveable's transform, which would add to its new position.
function clearTransforms(done)
{
    done.items
        .filter((item) => !item.driver.Hosted)
        .forEach((item) =>
        {
            item.element.style.transform = item.saved.transform;
        });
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
        done.items.forEach((item) => Object.assign(item.element.style, item.saved));
        CancelContentGesture();
    }
    else
    {
        await commit(done);
    }
    EndContentGesture();
    SetFitFrozen(false);
    clearTransforms(done);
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

function groupOptions()
{
    return {
        resizable: false,
        scalable: false,
    };
}

function singleOptions(target)
{
    const { entry, driver } = target;
    const boxed = driver.Edges;
    const resizable = CanResize(entry, driver);
    return {
        resizable: Boolean(boxed && resizable),
        scalable: Boolean(!boxed && resizable),
        keepRatio: !boxed,
        renderDirections: boxed
            ? config.options.renderDirections
            : config.scaleDirections,
    };
}

// The toolbar's Snap switch turns Moveable's guide snapping on or off.
function snapOptions()
{
    return { snappable: Boolean(SnapSettings()[config.snap.enabledKey]) };
}

function optionsFor(targets)
{
    const [first] = targets;
    const face = first.element.closest(config.faceSelector);
    const grouped = targets.length > 1;
    return {
        ...config.options,
        ...(grouped
            ? groupOptions()
            : singleOptions(first)),
        target: grouped
            ? elementsOf(targets)
            : first.element,
        ...snapOptions(),
        container: document.body,
        bounds: boundsOf(face),
        elementGuidelines: guidelinesOf(face, elementsOf(targets)),
        minWidth: config.minSizePx,
        minHeight: config.minSizePx,
    };
}

function moveTransform(event)
{
    const target = session?.items.find((item) => item.element === event.target);
    const [x, y] = GridDelta(target, event.beforeTranslate);
    return target?.driver.VerticalOnly
        ? config.verticalTransform.replace(config.yToken, y)
        : config.translateTransform.replace(config.xToken, x).replace(config.yToken, y);
}

function startGesture(event, action)
{
    begin(action);
    if (event.inputEvent?.altKey && event.setFixedDirection)
    {
        event.setFixedDirection(config.centre);
    }
}

// A release without a drag is a click: Moveable's area took it, so the part under it is picked here.
function onRelease(event)
{
    finish(event.isDrag === false || !session);
    if (event.isDrag === false)
    {
        SelectPartAtPointer(event.inputEvent ?? event);
    }
}

function bindEvents(instance)
{
    instance.on(config.events.dragStart, () => begin(config.actions.move));
    instance.on(config.events.drag, (event) =>
    {
        event.target.style.transform = moveTransform(event);
    });
    instance.on(config.events.dragEnd, onRelease);
    instance.on(config.events.resizeStart, (event) => startGesture(event, config.actions.resize));
    instance.on(config.events.resize, (event) =>
    {
        Object.assign(event.target.style, {
            width: pixels(event.width),
            height: pixels(event.height),
            transform: event.drag.transform,
        });
    });
    instance.on(config.events.resizeEnd, () => finish(false));
    instance.on(config.events.scaleStart, (event) => startGesture(event, config.actions.scale));
    instance.on(config.events.scale, (event) =>
    {
        event.target.style.transform = event.drag.transform;
    });
    instance.on(config.events.scaleEnd, () => finish(false));
    bindGroupEvents(instance);
}

function bindGroupEvents(instance)
{
    instance.on(config.events.dragGroupStart, () => begin(config.actions.move));
    instance.on(config.events.dragGroup, (event) => event.events.forEach((single) =>
    {
        single.target.style.transform = moveTransform(single);
    }));
    instance.on(config.events.dragGroupEnd, onRelease);
}

async function sync()
{
    const targets = MoveTargets();
    if (!targets.length)
    {
        moveable?.destroy();
        moveable = null;
        held = [];
        WatchElements(owner, []);
        return;
    }
    if (moveable && !session && !sameElements(targets))
    {
        moveable.destroy();
        moveable = null;
    }
    held = targets;
    if (moveable && !session)
    {
        Object.assign(moveable, snapOptions());
        moveable.updateRect();
        WatchElements(owner, elementsOf(held));
        return;
    }
    if (moveable || creating)
    {
        return;
    }
    creating = LoadVendor(config.library);
    const Library = await creating;
    creating = null;
    const fresh = MoveTargets();
    if (!fresh.length)
    {
        return;
    }
    held = fresh;
    moveable = new Library(document.body, optionsFor(fresh));
    bindEvents(moveable);
    WatchElements(owner, elementsOf(held));
}

/** Starts Moveable on the selected parts; later calls do nothing more. */
export function InstallFaceMoveable()
{
    OnFaceSelectionChange(() => sync());
    OnLayoutChange(() => sync());
    OnSnapChange(() => sync());
    document.addEventListener(config.keyEvent, onKey, true);
}
