// The hand edits on the selected face parts that Moveable does not draw: the arrow keys nudge and
// Shift-scroll scales the selection, and a text part shows the shared-rule chip. One part or
// several are edited by the same delta or factor, each written to its own field by its driver
// (faceHandles/drivers.js); this module only reads the keys and the wheel.
import {
    MoveSessions,
    ScaleShift,
    ScaleSessions,
} from '../engineAdapter.js';
import {
    FaceElementOf,
    OnFaceSelectionChange,
    SelectedFaceParts,
    SetFrameResolver,
} from './faceSelection.js';
import {
    OnLayoutChange,
    SetNodeStyle,
    WatchElements,
} from './overlayNodes.js';
import { IsTextEntry } from './shortcuts.js';
import { ContentGestureBurst, GestureLabel } from './contentUndo.js';
import { DriverFor } from './faceHandles/drivers.js';
import { IsLocked } from './faceMoveable/targets.js';
import { SharedRuleChip, SharedRuleNotice } from './faceHandles/sharedRule.js';
import chipConfig from './faceHandles/sharedRule.json' with { type: 'json' };
import config from './faceHandles.json' with { type: 'json' };

let handled = [];
let requestPaint = () => {};
const handlesOwner = Symbol(config.owner);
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

// Only the in-flow lines are held back by the driver's drag switch; the title nudges.
function canDrag(item)
{
    return !IsLocked(item.driver, item.entry);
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

function paintChip()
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
    const anchor = groupRect(handled);
    const above = anchor.top - chipConfig.gapPx - chipConfig.chipHeightPx;
    place(chip, anchor.left, Math.max(above, chipConfig.minTopPx));
}

// Redraws the chip from where the parts are now.
function paint()
{
    handled = handledEntries(SelectedFaceParts());
    WatchElements(handlesOwner, handled.map((item) => item.element));
    if (!handled.length)
    {
        notice = null;
    }
    paintChip();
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
