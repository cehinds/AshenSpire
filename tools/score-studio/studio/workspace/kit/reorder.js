// One drag-to-reorder behaviour for everything with an order; a glowing line shows where it
// lands. A drop outside the container can hand the piece to another place through `external`.
import kit from '../config/kit.json' with { type: 'json' };
import { DomEvent, DomTag } from '../../kit/dom.js';
import { DragStartPx } from './components.js';
import { El, Pixels } from './el.js';
import {
    IsClickSuppressed,
    KitFrame,
    ReleaseClickGuard,
    SuppressNextClick,
} from './kitHost.js';

const { reorder } = kit;
const { classes, lineGap } = reorder;
const state = { guardInstalled: false };

function installClickGuard()
{
    if (state.guardInstalled)
    {
        return;
    }
    state.guardInstalled = true;
    document.addEventListener(DomEvent.Click, event =>
    {
        if (!IsClickSuppressed())
        {
            return;
        }
        ReleaseClickGuard();
        event.stopPropagation();
        event.preventDefault();
    }, true);
}

function slotInColumn(boxes, pointerY)
{
    const index = boxes.findIndex(box => pointerY < box.top + box.height / 2);
    return index < 0
        ? boxes.length
        : index;
}

function slotInRows(boxes, pointerX, pointerY)
{
    const tolerance = reorder.rowTolerancePx;
    const rowBoxes = boxes
        .map((box, index) => ({ box, index }))
        .filter(({ box }) => pointerY >= box.top - tolerance && pointerY <= box.bottom + tolerance);
    if (rowBoxes.length === 0)
    {
        return pointerY < boxes[0].top
            ? 0
            : boxes.length;
    }
    const before = rowBoxes.find(({ box }) => pointerX < box.left + box.width / 2);
    return before
        ? before.index
        : rowBoxes[rowBoxes.length - 1].index + 1;
}

/** The slot (0 to boxes) a pointer is nearest to, in a column ("y") or in wrapped rows. */
export function DropSlot(itemNodes, axis, pointerX, pointerY)
{
    const boxes = itemNodes.map(node => node.getBoundingClientRect());
    return axis === reorder.verticalAxis
        ? slotInColumn(boxes, pointerY)
        : slotInRows(boxes, pointerX, pointerY);
}

/** The line's box, in px numbers, for a slot among the item boxes. */
export function DropLineBox(boxes, slot, axis)
{
    const after = slot >= boxes.length;
    const box = boxes[after ? boxes.length - 1 : slot];
    if (axis === reorder.verticalAxis)
    {
        const edge = after
            ? box.bottom + lineGap.afterY
            : box.top - lineGap.beforeY;
        return {
            left: box.left,
            width: box.width,
            top: edge - reorder.lineCentrePx,
            height: reorder.lineThicknessPx,
        };
    }
    return {
        left: after
            ? box.right + lineGap.afterX
            : box.left - lineGap.beforeX,
        width: reorder.lineThicknessPx,
        top: box.top,
        height: box.height,
    };
}

/** Moves the landing line to the slot. */
export function PlaceDropLine(line, itemNodes, slot, axis)
{
    const boxes = itemNodes.map(node => node.getBoundingClientRect());
    const box = DropLineBox(boxes, slot, axis);
    line.style.left = Pixels(box.left);
    line.style.width = Pixels(box.width);
    line.style.top = Pixels(box.top);
    line.style.height = Pixels(box.height);
}

/** Moves one key within a subset of an array, keeping every other entry where it was. */
export function ReorderSubset(array, keyOf, shownKeys, from, to)
{
    const moved = [...shownKeys];
    const [movedKey] = moved.splice(from, 1);
    moved.splice(to, 0, movedKey);
    const slots = array
        .map((entry, index) => shownKeys.includes(keyOf(entry)) ? index : -1)
        .filter(index => index >= 0);
    const byKey = new Map(array.map(entry => [keyOf(entry), entry]));
    slots.forEach((slotIndex, order) =>
    {
        array[slotIndex] = byKey.get(moved[order]);
    });
}

function grabbedItem(container, options, event)
{
    if (event.button !== reorder.primaryButton)
    {
        return null;
    }
    const item = event.target.closest(options.itemSelector);
    if (!item || !container.contains(item))
    {
        return null;
    }
    if (options.handle && !event.target.closest(options.handle))
    {
        return null;
    }
    const onControl = event.target.closest(reorder.controlsSelector);
    return !options.handle && !options.allowControls && onControl
        ? null
        : item;
}

function visibleItems(container, options, item)
{
    return [...container.querySelectorAll(options.itemSelector)].filter(node =>
        node.parentElement === item.parentElement
        && !node.hidden
        && node.getClientRects().length > 0);
}

function clearDropMarks()
{
    for (const node of KitFrame().querySelectorAll(reorder.dropTargetSelector))
    {
        node.classList.remove(classes.drop);
    }
}

// True while the pointer is over a zone outside the container that takes this kind of piece.
function trackExternal(session, event)
{
    clearDropMarks();
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const inside = session.container.contains(hit);
    session.outside = inside
        ? null
        : session.options.external.zoneAt(event.clientX, event.clientY, session.externalKind);
    if (session.outside)
    {
        session.outside.classList.add(classes.drop);
        session.outside.dataset[reorder.dropXKey] = String(event.clientX);
    }
    if (session.line)
    {
        session.line.hidden = Boolean(session.outside);
    }
    return Boolean(session.outside);
}

function startLine(session)
{
    session.line = El(DomTag.Div, classes.line);
    document.body.append(session.line);
    document.body.classList.add(classes.dragActive);
    session.item.classList.add(classes.dragging);
}

function onPointerMove(session, event)
{
    const travelled = Math.hypot(event.clientX - session.startX, event.clientY - session.startY);
    if (!session.line && travelled < DragStartPx())
    {
        return;
    }
    if (session.externalKind && trackExternal(session, event))
    {
        return;
    }
    if (!session.line)
    {
        startLine(session);
    }
    const nodes = session.items();
    if (!session.item.isConnected || nodes.length === 0)
    {
        return;
    }
    session.slot = DropSlot(nodes, session.options.axis, event.clientX, event.clientY);
    PlaceDropLine(session.line, nodes, session.slot, session.options.axis);
}

function dropOutside(session)
{
    const zone = session.outside;
    session.options.external.drop(
        {
            value: session.item.dataset[reorder.itemKeyDataKey],
            kind: session.externalKind,
            from: null,
        },
        zone.dataset[reorder.dropDataKey],
        Number(zone.dataset[reorder.dropXKey]),
    );
}

function finishDrag(session)
{
    clearDropMarks();
    if (!session.line)
    {
        return;
    }
    session.line.remove();
    document.body.classList.remove(classes.dragActive);
    session.item.classList.remove(classes.dragging);
    SuppressNextClick();
    setTimeout(ReleaseClickGuard, reorder.clickGuardMs);
    if (session.outside)
    {
        dropOutside(session);
        return;
    }
    const to = session.slot > session.from
        ? session.slot - 1
        : session.slot;
    if (to !== session.from)
    {
        const keys = session.items().map(node => node.dataset[reorder.itemKeyDataKey]);
        session.options.onMove(session.from, to, keys);
    }
}

function beginDrag(container, options, item, startEvent)
{
    const items = () => visibleItems(container, options, item);
    const from = items().indexOf(item);
    const session = {
        container,
        options,
        item,
        items,
        from,
        slot: from,
        startX: startEvent.clientX,
        startY: startEvent.clientY,
        line: null,
        outside: null,
        externalKind: options.external
            ? options.external.kindOf(item)
            : null,
    };
    const move = event => onPointerMove(session, event);
    const up = () =>
    {
        document.removeEventListener(DomEvent.PointerMove, move);
        document.removeEventListener(DomEvent.PointerUp, up);
        finishDrag(session);
    };
    document.addEventListener(DomEvent.PointerMove, move);
    document.addEventListener(DomEvent.PointerUp, up);
}

/**
 * Lets the container's items (options.itemSelector) be dragged into a new order.
 * options: axis, handle, allowControls, onMove(from, to, keys), external { kindOf, zoneAt, drop }.
 */
export function MakeReorderable(container, options)
{
    installClickGuard();
    container.addEventListener(DomEvent.PointerDown, event =>
    {
        const item = grabbedItem(container, options, event);
        if (item)
        {
            beginDrag(container, options, item, event);
        }
    });
}
