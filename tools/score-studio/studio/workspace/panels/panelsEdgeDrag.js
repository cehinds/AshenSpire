// Dragging an edge tab: along its strip it reorders, and out of the strip it becomes a normal pane
// drag. The slot and line maths is pure; the drag hands the move to the panels store.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El, Pixels } from '../kit/el.js';
import { DragStartPx } from '../kit/components.js';
import { WorkspaceToast } from '../kit/toast.js';
import { StartPanelDrag } from './panelsDrag.js';
import { SetTabDragging } from './panelsDragState.js';
import { OnPanelsHook, PanelsHooks } from './panelsHooks.js';
import { ReorderEdgeTab } from './panelsModelDocks.js';
import { Zones } from './panelsShared.js';
import { MutatePanels } from './panelsStore.js';
import { DomTag, DomEvent } from '../../kit/dom.js';

const {
    classes,
    selectors,
    edgeDrag,
    primaryButton,
} = dragConfig;
const HALF = 0.5;
const REFUSED_TEXT_KEY = 'workspacePanels.interaction.edgeReorderRefused';

/** True when the pointer is further than the slack outside the strip's box. */
export function PointerLeftStrip(stripBox, pointer, slack)
{
    const beyondX = pointer.x < stripBox.left - slack
        || pointer.x > stripBox.left + stripBox.width + slack;
    const beyondY = pointer.y < stripBox.top - slack
        || pointer.y > stripBox.top + stripBox.height + slack;
    return beyondX || beyondY;
}

/**
 * The tab the pointer is before (or the last tab, after it) as { index, before }, for the tabs'
 * boxes in strip order. A bottom strip runs across, the side strips down.
 */
export function EdgeSlot(zone, tabBoxes, pointer)
{
    const across = zone === Zones.bottom;
    const point = across
        ? pointer.x
        : pointer.y;
    const index = tabBoxes.findIndex((box) =>
    {
        const middle = across
            ? box.left + box.width * HALF
            : box.top + box.height * HALF;
        return point < middle;
    });
    return index >= 0
        ? { index, before: true }
        : { index: tabBoxes.length - 1, before: false };
}

/** The drop line beside a tab: before or after it, along the strip's axis. */
export function EdgeLineBox(zone, tabBox, before)
{
    const thickness = edgeDrag.lineWidthPx;
    if (zone === Zones.bottom)
    {
        const edge = before
            ? tabBox.left
            : tabBox.left + tabBox.width;
        return {
            left: edge + edgeDrag.lineOffsetPx,
            top: tabBox.top,
            width: thickness,
            height: tabBox.height,
        };
    }
    const edge = before
        ? tabBox.top
        : tabBox.top + tabBox.height;
    return {
        left: tabBox.left,
        top: edge + edgeDrag.lineOffsetPx,
        width: tabBox.width,
        height: thickness,
    };
}

function placeLine(line, box)
{
    line.style.left = Pixels(box.left);
    line.style.top = Pixels(box.top);
    line.style.width = Pixels(box.width);
    line.style.height = Pixels(box.height);
}

function startEvent(target, x, y)
{
    return {
        target,
        button: primaryButton,
        clientX: x,
        clientY: y,
        currentTarget: target,
    };
}

function endDrag(drag, tab, onMove)
{
    document.removeEventListener(DomEvent.PointerMove, onMove);
    drag.line?.remove();
    drag.line = null;
    tab.classList.remove(classes.dragging);
}

function beginLine(tab)
{
    const line = El(DomTag.Div, classes.edgeDropLine);
    document.body.append(line);
    tab.classList.add(classes.dragging);
    SetTabDragging(true);
    return line;
}

function dropOnSlot(id, slot)
{
    const targetId = slot.tab.dataset.tab;
    const reordered = MutatePanels((panels) =>
    {
        return ReorderEdgeTab(panels, id, targetId, slot.before);
    });
    if (!reordered)
    {
        WorkspaceToast(StudioText(REFUSED_TEXT_KEY));
    }
}

function followPointer(drag, zone, strip, tab, pointer)
{
    const others = [...strip.querySelectorAll(selectors.edgeTab)].filter((item) => item !== tab);
    if (!others.length)
    {
        return;
    }
    const found = EdgeSlot(zone, others.map((item) => item.getBoundingClientRect()), pointer);
    const tabAt = others[found.index];
    drag.slot = {
        tab: tabAt,
        before: found.before,
    };
    placeLine(drag.line, EdgeLineBox(zone, tabAt.getBoundingClientRect(), found.before));
}

function startEdgeTabDrag(zone, id, event)
{
    if (event.button !== primaryButton)
    {
        return;
    }
    const tab = event.currentTarget;
    const strip = tab.closest(selectors.tabStrip);
    const start = {
        x: event.clientX,
        y: event.clientY,
    };
    const drag = {
        line: null,
        slot: null,
        handedOff: false,
    };
    const onMove = (moveEvent) =>
    {
        const pointer = {
            x: moveEvent.clientX,
            y: moveEvent.clientY,
        };
        if (!drag.line && Math.hypot(pointer.x - start.x, pointer.y - start.y) < DragStartPx())
        {
            return;
        }
        if (PointerLeftStrip(strip.getBoundingClientRect(), pointer, edgeDrag.leavePx))
        {
            endDrag(drag, tab, onMove);
            drag.handedOff = true;
            StartPanelDrag(id, startEvent(tab, start.x, start.y), tab);
            return;
        }
        drag.line = drag.line || beginLine(tab);
        followPointer(drag, zone, strip, tab, pointer);
    };
    const onUp = () =>
    {
        const dropped = Boolean(drag.line) && Boolean(drag.slot);
        endDrag(drag, tab, onMove);
        if (drag.handedOff)
        {
            return;
        }
        SetTabDragging(false);
        if (dropped)
        {
            dropOnSlot(id, drag.slot);
        }
    };
    document.addEventListener(DomEvent.PointerMove, onMove);
    document.addEventListener(DomEvent.PointerUp, onUp, { once: true });
}

function drawEdgeTab(tabElement, paneId, zone)
{
    tabElement.addEventListener(DomEvent.PointerDown, (event) =>
    {
        startEdgeTabDrag(zone, paneId, event);
    });
}

/** Registers the edge tab drag on the renderer's hook; returns the remover. */
export function InstallEdgeDrag()
{
    return OnPanelsHook(PanelsHooks.edgeTabDrawn, drawEdgeTab);
}
