// Draws the splits of a dock layout and runs the drags of their splitters and of a zone's edge.
// A split's children get a flex share from its sizes; a drag moves the border between two.
import workspace from './dockWorkspace.json' with { type: 'json' };
import {
    CreateElement,
    ReconcileChildren,
} from './dockDom.js';
import { BeginPointerDrag } from '../kit/pointerDrag.js';

const DOM = workspace.dom;
const { classes: CLASSES, attributes: ATTRIBUTES, tags: TAGS, events: EVENTS } = DOM;
const MOCKUP_CLASSES = DOM.mockupClasses;
const DIRECTIONS = workspace.directions;
const ZONE_DRAG = workspace.zoneDrag;
const SPLITTERS = workspace.splitters;
const PIXELS = workspace.sizeUnit;
const AXIS_X = 'x';
const FIRST = 0;
const NEXT = 1;
const PERCENT_UNIT = '%';

function buildSplit(id)
{
    const element = CreateElement(TAGS.block, CLASSES.split);
    element.setAttribute(ATTRIBUTES.node, id);
    return {
        element,
        children: [],
    };
}

function applySplitSizes(record, split)
{
    record.children.forEach((child, index) =>
    {
        child.style.flex = `${split.sizes[index]} ${NEXT} ${FIRST}${PERCENT_UNIT}`;
    });
}

// Moves the border between two neighbours by `fraction` of the split, keeping both a minimum.
function movedSizes(startSizes, index, fraction)
{
    const combined = startSizes[index] + startSizes[index + NEXT];
    const minimum = SPLITTERS.minFraction;
    const first = Math.min(Math.max(startSizes[index] + fraction, minimum), combined - minimum);
    const sizes = [...startSizes];
    sizes[index] = first;
    sizes[index + NEXT] = combined - first;
    return sizes;
}

function dragSplit(view, event, record, id, index)
{
    const split = view.layout.nodes[id];
    const isRow = split.direction === DIRECTIONS.row;
    const box = record.element.getBoundingClientRect();
    const total = isRow
        ? box.width
        : box.height;
    if (!total)
    {
        return;
    }
    event.preventDefault?.();
    const startSizes = [...split.sizes];
    const origin = isRow
        ? event.clientX
        : event.clientY;
    const apply = (sizes) =>
    {
        view.layout.Resize(id, sizes);
        applySplitSizes(record, split);
    };
    BeginPointerDrag({
        event,
        thresholdPx: SPLITTERS.thresholdPx,
        onMove: (point) =>
        {
            const position = isRow
                ? point.x
                : point.y;
            apply(movedSizes(startSizes, index, (position - origin) / total));
        },
        onCommit: () => view.handlers.onChange?.(),
        onCancel: () => apply(startSizes),
    });
}

function createSplitter(view, record, id, index)
{
    const splitter = CreateElement(
        TAGS.block,
        CLASSES.splitter,
        `${CLASSES.splitterPrefix}${view.layout.nodes[id].direction}`,
    );
    splitter.addEventListener(EVENTS.pointerDown, (event) =>
    {
        dragSplit(view, event, record, id, index);
    });
    return splitter;
}

/** Draws the split `id` with a splitter between its children and returns its element. */
export function RenderSplit(view, id, placed)
{
    const split = view.layout.nodes[id];
    const record = view.Record(id, () => buildSplit(id));
    record.element.className = [
        CLASSES.split,
        MOCKUP_CLASSES[CLASSES.split],
        `${CLASSES.splitPrefix}${split.direction}`,
    ].join(' ');
    record.children = split.children.map((childId) => view.NodeElement(childId, placed));
    const parts = [];
    record.children.forEach((child, index) =>
    {
        if (index > FIRST)
        {
            parts.push(createSplitter(view, record, id, index - NEXT));
        }
        parts.push(child);
    });
    ReconcileChildren(record.element, parts);
    applySplitSizes(record, split);
    return record.element;
}

/** Sets a side zone's element to its saved size; a zone left at its default follows the window. */
export function ApplyZoneSize(view, zone)
{
    const property = ZONE_DRAG[zone].property;
    const limits = workspace.zoneSizes[zone];
    const size = view.layout.zoneSizes[zone];
    view.zoneElements[zone].style[property] = limits.defaultCss && size === limits.default
        ? limits.defaultCss
        : `${size}${PIXELS}`;
}

/** Drags a zone's edge: the pointer sizes the zone, clamped by the layout. */
export function DragZone(view, event, zone)
{
    const drag = ZONE_DRAG[zone];
    const startSize = view.layout.zoneSizes[zone];
    const origin = drag.axis === AXIS_X
        ? event.clientX
        : event.clientY;
    event.preventDefault?.();
    BeginPointerDrag({
        event,
        thresholdPx: SPLITTERS.thresholdPx,
        onMove: (point) =>
        {
            const position = drag.axis === AXIS_X
                ? point.x
                : point.y;
            view.layout.SetZoneSize(zone, startSize + drag.sign * (position - origin));
            ApplyZoneSize(view, zone);
        },
        onCommit: () => view.handlers.onChange?.(),
        onCancel: () =>
        {
            view.layout.SetZoneSize(zone, startSize);
            ApplyZoneSize(view, zone);
        },
    });
}
