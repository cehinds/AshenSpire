// Hand handles for the selected face parts: drag to move, drag a corner (or a text box edge) or
// Shift-scroll to resize. One part gets its own handles; several parts get one box around them,
// and a move or scale applies the same delta or factor to each, written to its own field. The
// drivers (faceHandles/drivers.js) know the fields; this module only draws and tracks the drag.
import {
    MoveSessions,
    ScaleShift,
    ScaleSessions,
    SetSnapSettings,
} from '../engineAdapter.js';
import {
    ApplyFaceSelection,
    FaceElementOf,
    OnFaceSelectionChange,
    PartAtPoint,
    SelectedFaceParts,
    SetFrameResolver,
    SuspendFaceHover,
} from './faceSelection.js';
import {
    NodePool,
    OnLayoutChange,
    SetNodeRect,
    SetNodeStyle,
    WatchElements,
} from './overlayNodes.js';
import { NotifyInfo } from './deployNotify.js';
import { SelectModes } from './selectionModes.js';
import { SetFitFrozen } from './fitFreeze.js';
import { IsTextEntry } from './shortcuts.js';
import {
    BeginContentGesture,
    CancelContentGesture,
    ContentGestureBurst,
    GestureLabel,
    EndContentGesture,
} from './contentUndo.js';
import { CanResize, DriverFor } from './faceHandles/drivers.js';
import { SharedRuleChip, SharedRuleNotice } from './faceHandles/sharedRule.js';
import { MoveableHostRect } from './faceMoveable.js';
import chipConfig from './faceHandles/sharedRule.json' with { type: 'json' };
import config from './faceHandles.json' with { type: 'json' };

let layer = null;
let handled = [];
let nodes = null;
let requestPaint = () => {};
const handlesOwner = Symbol(config.classes.layer);
let notice = null;
let chip = null;
let chipText = config.blank;

function fill(template, value)
{
    return template.replace(config.dom.valueToken, value);
}

function place(node, left, top)
{
    SetNodeStyle(node, config.dom.leftProperty, fill(config.dom.pixels, left));
    SetNodeStyle(node, config.dom.topProperty, fill(config.dom.pixels, top));
}

function handleNodes()
{
    nodes ??= NodePool(layerElement(), createHandleNode);
    return nodes;
}

function layerElement()
{
    if (!layer)
    {
        layer = document.createElement(config.dom.tag);
        layer.className = config.classes.layer;
        document.body.append(layer);
    }
    return layer;
}

function unionRect(rects)
{
    const left = Math.min(...rects.map((rect) => rect.left));
    const top = Math.min(...rects.map((rect) => rect.top));
    const right = Math.max(...rects.map((rect) => rect.right));
    const bottom = Math.max(...rects.map((rect) => rect.bottom));
    return {
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
    };
}

// The element a part's outline and handles surround, which is the one a gesture writes.
function frameElementFor(entry, element)
{
    const driver = DriverFor(entry);
    return driver?.HandleElement
        ? driver.HandleElement(element, entry)
        : element;
}

// The entries with hand handles on the face of the first one, with their elements.
function handledEntries(entries)
{
    const withDrivers = entries
        .map((entry) => ({
            entry,
            driver: DriverFor(entry),
            element: FaceElementOf(entry),
        }))
        .map((item) => ({
            ...item,
            element: item.element && frameElementFor(item.entry, item.element),
        }))
        .filter((item) => item.driver && item.element && !item.driver.Hosted);
    const faceKey = withDrivers[0]?.entry.faceKey;
    return withDrivers.filter((item) => item.entry.faceKey === faceKey);
}

function groupRect(items)
{
    return unionRect(items.map((item) => item.element.getBoundingClientRect()));
}

function faceUnit(items)
{
    const face = items[0].element.closest(config.faceSelector);
    return {
        face: face.getBoundingClientRect(),
        perCqw: face.getBoundingClientRect().width / config.cqwPerFace,
    };
}

// A factor from a corner drag: the group grows by the drag's share along the diagonal.
function factorFor(handle, pixelDelta, rect)
{
    const [signX, signY] = config.corners[handle];
    const grown = (signX * pixelDelta.x + signY * pixelDelta.y) / config.cornerAxes;
    const size = (rect.width + rect.height) / config.cornerAxes;
    return 1 + grown / size;
}

async function beginSessions(items)
{
    const context = { selectedIds: items.map((item) => item.entry.partId) };
    return Promise.all(items.map(async (item) => ({
        ...item,
        startRect: item.element.getBoundingClientRect(),
        session: await item.driver.Begin(item.entry, item.element, context),
    })));
}

function applyMove(sessions, pixelDelta, scope, event)
{
    const delta = {
        x: pixelDelta.x / scope.perCqw,
        y: pixelDelta.y / scope.perCqw,
    };
    const corner = {
        left: (scope.start.left - scope.face.left) / scope.perCqw,
        top: (scope.start.top - scope.face.top) / scope.perCqw,
    };
    MoveSessions(sessions.map((item) => item.session), corner, delta, event[config.snapOffKey]);
}

// With several parts each also moves, so the group scales about its top left like a design tool.
function scaleGroup(sessions, factor, scope, snapOff)
{
    const shifts = sessions.length === config.single
        ? []
        : sessions.map((item) => ScaleShift(
            cqwCorner(item.startRect, scope),
            cqwCorner(scope.start, scope),
            factor,
        ));
    ScaleSessions(sessions.map((item) => item.session), factor, snapOff, shifts);
}

function cqwCorner(rect, scope)
{
    return {
        left: rect.left / scope.perCqw,
        top: rect.top / scope.perCqw,
    };
}

function applyResize(sessions, handle, pixelDelta, scope, event)
{
    const options = { snapOff: event[config.snapOffKey] };
    if (sessions.length === config.single && sessions[0].session.Resize)
    {
        const delta = {
            x: pixelDelta.x / scope.perCqw,
            y: pixelDelta.y / scope.perCqw,
        };
        sessions[0].session.Resize(handle, delta, options);
        return;
    }
    const factor = factorFor(handle, pixelDelta, scope.start);
    scaleGroup(sessions, factor, scope, options.snapOff);
}

// The pointer's total travel from the press, with Shift slowing the part of it made while held.
// Nothing moves until the pointer has travelled the drag threshold, so a click changes nothing.
function advanceTrack(track, origin, moveEvent, label, freeze)
{
    const step = {
        x: moveEvent.clientX - track.last.x,
        y: moveEvent.clientY - track.last.y,
    };
    const gain = moveEvent[config.fineKey]
        ? config.fineGain
        : config.single;
    track.last = {
        x: moveEvent.clientX,
        y: moveEvent.clientY,
    };
    track.pixelDelta = {
        x: track.pixelDelta.x + step.x * gain,
        y: track.pixelDelta.y + step.y * gain,
    };
    if (track.started)
    {
        return;
    }
    const travelled = Math.hypot(moveEvent.clientX - origin.x, moveEvent.clientY - origin.y);
    if (travelled < config.dragThresholdPx)
    {
        return;
    }
    track.started = true;
    BeginContentGesture(label);
    SetFitFrozen(freeze);
}

// A click on the frame's body, with no drag, selects the innermost part under it; Alt keeps the
// part the frame belongs to, so the parent stays reachable.
function selectDeepest(upEvent)
{
    if (!upEvent || upEvent[config.parentKey])
    {
        return;
    }
    const entry = PartAtPoint(upEvent.clientX, upEvent.clientY);
    if (!entry)
    {
        return;
    }
    const mode = upEvent[config.addKey]
        ? SelectModes.add
        : SelectModes.replace;
    ApplyFaceSelection([entry], mode);
}

function gestureAction(handle, sessions)
{
    if (!handle)
    {
        return config.actions.move;
    }
    return sessions.length === config.single && sessions[0].session.Resize
        ? config.actions.resize
        : config.actions.scale;
}

// A driver may name a config switch that must be on before its parts can be dragged.
function canDrag(item)
{
    const switchKey = item.driver.DragSwitch;
    return !switchKey || config[switchKey];
}

let toldLocked = false;

function tellLocked()
{
    if (toldLocked)
    {
        return;
    }
    toldLocked = true;
    NotifyInfo(config.messages.locked);
}

async function beginGesture(event, handle)
{
    event.preventDefault();
    event.stopPropagation();
    const items = handled.slice();
    // Measured before any await: a redraw while the sessions open replaces the elements.
    const scope = {
        ...faceUnit(items),
        start: groupRect(items),
    };
    SuspendFaceHover(true);
    const sessions = await beginSessions(items.filter(canDrag));
    const origin = {
        x: event.clientX,
        y: event.clientY,
    };
    SetSnapSettings({ thresholdCqw: config.snapRadiusPx / scope.perCqw });
    const label = GestureLabel(
        gestureAction(handle, sessions),
        items.map((item) => item.entry.partId),
    );
    const freeze = config.autoFitDuringDrag === config.freezeValue
        && sessions.some((item) => item.driver.FreezesFit);
    const track = { started: false, last: origin, pixelDelta: { x: 0, y: 0 } };
    const apply = (moveEvent) =>
    {
        advanceTrack(track, origin, moveEvent, label, freeze);
        if (!track.started)
        {
            return;
        }
        if (!sessions.length)
        {
            tellLocked();
            return;
        }
        if (handle)
        {
            applyResize(sessions, handle, track.pixelDelta, scope, moveEvent);
        }
        else
        {
            applyMove(sessions, track.pixelDelta, scope, moveEvent);
        }
        drawFrame();
    };
    // The pointer can report faster than the screen draws, so the latest position is applied
    // once per frame, and any left over is applied before the gesture ends.
    let waiting = null;
    let frame = null;
    const flushMove = () =>
    {
        frame = null;
        const latest = waiting;
        waiting = null;
        if (latest)
        {
            apply(latest);
        }
    };
    const move = (moveEvent) =>
    {
        waiting = moveEvent;
        frame ??= requestAnimationFrame(flushMove);
    };
    const finish = async (cancelled, upEvent) =>
    {
        cancelAnimationFrame(frame);
        if (!cancelled)
        {
            flushMove();
        }
        waiting = null;
        SuspendFaceHover(false);
        window.removeEventListener(config.dom.events.move, move, true);
        window.removeEventListener(config.dom.events.up, stop, true);
        window.removeEventListener(config.dom.events.key, onKey, true);
        await Promise.all(sessions.map((item) => (cancelled
            ? item.session.Discard?.()
            : item.session.Flush?.())));
        if (cancelled)
        {
            CancelContentGesture();
        }
        EndContentGesture();
        SetFitFrozen(false);
        refreshNotice();
        if (!cancelled && !track.started && !handle)
        {
            selectDeepest(upEvent);
        }
    };
    const stop = (upEvent) => finish(false, upEvent);
    const onKey = (keyEvent) =>
    {
        if (keyEvent.key === config.cancelKey)
        {
            finish(true);
        }
    };
    window.addEventListener(config.dom.events.move, move, true);
    window.addEventListener(config.dom.events.up, stop, true);
    window.addEventListener(config.dom.events.key, onKey, true);
}

function createHandleNode(key)
{
    const node = document.createElement(config.dom.tag);
    const isMove = key === config.moveKey;
    node.className = isMove
        ? config.classes.move
        : config.classes.handle;
    if (!isMove)
    {
        node.dataset[config.handleAttribute] = key;
        node.style.cursor = config.cornerCursors[key] ?? config.edgeCursors[key];
    }
    node.addEventListener(
        config.dom.events.down,
        (event) => beginGesture(event, isMove ? null : key),
    );
    return node;
}

function placeHandle(key, rect, vector)
{
    const node = handleNodes().Node(key);
    const [signX, signY] = vector;
    place(
        node,
        rect.left + rect.width * (signX + 1) / config.cornerAxes,
        rect.top + rect.height * (signY + 1) / config.cornerAxes,
    );
}

function paintHandles(rect, resizable, edges)
{
    const keys = [config.moveKey];
    SetNodeRect(handleNodes().Node(config.moveKey), rect);
    const vectors = {
        ...(resizable ? config.corners : {}),
        ...(resizable && edges ? config.edgeHandles : {}),
    };
    Object.entries(vectors).forEach(([key, vector]) =>
    {
        keys.push(key);
        placeHandle(key, rect, vector);
    });
    handleNodes().Keep(keys);
}

// The notice depends on the draft rules, so it is worked out again when the selection or a
// gesture changes them, not every frame.
async function refreshNotice()
{
    handled = handledEntries(SelectedFaceParts());
    notice = handled.length
        ? await SharedRuleNotice(handled)
        : null;
    schedulePaint();
}

function paintChip(rect)
{
    if (!notice)
    {
        chip?.remove();
        chip = null;
        return;
    }
    if (!chip || chipText !== notice.text)
    {
        chip?.remove();
        chip = SharedRuleChip(notice, refreshNotice);
        chipText = notice.text;
        document.body.append(chip);
    }
    const anchor = MoveableHostRect() ?? faceUnit(handled).face;
    const above = anchor.top - chipConfig.gapPx - chipConfig.chipHeightPx;
    place(chip, anchor.left, Math.max(above, chipConfig.minTopPx));
}

function paint()
{
    drawFrame();
}

// Redraws the frame and chip from where the parts are now; false when nothing is selected.
function drawFrame()
{
    handled = handledEntries(SelectedFaceParts());
    WatchElements(handlesOwner, handled.map((item) => item.element));
    if (!handled.length)
    {
        notice = null;
        handleNodes().Keep([]);
        paintChip(null);
        return false;
    }
    if (MoveableHostRect())
    {
        handleNodes().Keep([]);
        paintChip(null);
        return true;
    }
    const single = handled.length === config.single;
    const resizable = handled.some((item) => CanResize(item.entry, item.driver));
    const edges = single && handled[0].driver.Edges;
    paintHandles(groupRect(handled), resizable, edges);
    paintChip(groupRect(handled));
    return true;
}

function schedulePaint()
{
    requestPaint();
}

function onWheel(event)
{
    if (!event[config.shiftKey] || !handled.length)
    {
        return;
    }
    const rect = groupRect(handled);
    const inside = event.clientX >= rect.left && event.clientX <= rect.right
        && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside)
    {
        return;
    }
    event.preventDefault();
    scaleByNotch(handled.slice(), event);
}

async function scaleByNotch(items, event)
{
    const scope = {
        ...faceUnit(items),
        start: groupRect(items),
    };
    const partIds = items.map((item) => item.entry.partId);
    ContentGestureBurst(GestureLabel(config.actions.scale, partIds));
    const sessions = await beginSessions(items.filter(canDrag));
    const factor = event.deltaY > 0
        ? 1 / (1 + config.wheelFactor)
        : 1 + config.wheelFactor;
    scaleGroup(sessions, factor, scope, event[config.snapOffKey]);
}

function onArrowKey(event)
{
    const direction = config.arrows[event.key];
    if (!direction || !handled.length || IsTextEntry(event.target))
    {
        return;
    }
    event.preventDefault();
    const step = event[config.fineKey]
        ? config.nudgeBigCqw
        : config.nudgeCqw;
    nudge(handled.slice(), {
        x: direction[0] * step,
        y: direction[1] * step,
    });
}

// A nudge is a move of a fixed distance; a run of key presses is one undo step.
async function nudge(items, cqwDelta)
{
    const scope = {
        ...faceUnit(items),
        start: groupRect(items),
    };
    const partIds = items.map((item) => item.entry.partId);
    ContentGestureBurst(GestureLabel(config.actions.move, partIds));
    const sessions = await beginSessions(items.filter(canDrag));
    const pixelDelta = {
        x: cqwDelta.x * scope.perCqw,
        y: cqwDelta.y * scope.perCqw,
    };
    applyMove(sessions, pixelDelta, scope, { [config.snapOffKey]: true });
}

/** Starts drawing handles on the selection; later calls do nothing more. */
export function InstallFaceHandles()
{
    SetFrameResolver(frameElementFor);
    requestPaint = OnLayoutChange(paint);
    OnFaceSelectionChange(() =>
    {
        schedulePaint();
        refreshNotice();
    });
    document.addEventListener(config.dom.events.key, onArrowKey);
    document.addEventListener(config.dom.events.wheel, onWheel, {
        capture: true,
        passive: false,
    });
}
