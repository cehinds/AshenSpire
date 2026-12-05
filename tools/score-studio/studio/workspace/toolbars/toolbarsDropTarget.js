// Where a dragged toolbar would land: the pointer and the measured boxes in, a MoveToolbar target
// out. Pure: the drag measures the boxes (plain { left, top, right, bottom }) and calls this.
import rowB from '../config/rowB.json' with { type: 'json' };
import { ToolbarTargetKinds } from './toolbarsModel.js';

const { drag, edges, edgeNames } = rowB.toolbars;
const FIRST = 0;
const NONE = 0;
const ONE = 1;
const HALF = 2;

function contains(rect, point)
{
    return Boolean(rect)
        && point.x >= rect.left
        && point.x <= rect.right
        && point.y >= rect.top
        && point.y <= rect.bottom;
}

function isDrawn(rect)
{
    return Boolean(rect) && rect.right > rect.left && rect.bottom > rect.top;
}

function inflated(rect, amount)
{
    return {
        left: rect.left - amount,
        top: rect.top - amount,
        right: rect.right + amount,
        bottom: rect.bottom + amount,
    };
}

function middleOf(rect, vertical)
{
    return vertical
        ? (rect.top + rect.bottom) / HALF
        : (rect.left + rect.right) / HALF;
}

function isBefore(bar, point, vertical)
{
    if (vertical)
    {
        return middleOf(bar.rect, true) < point.y;
    }
    const lineAbove = point.y > bar.rect.bottom;
    const sameLine = point.y >= bar.rect.top && middleOf(bar.rect, false) < point.x;
    return lineAbove || sameLine;
}

// styles run from the region up to the frame. Pointer and visibility inherit (the region's own
// count); opacity multiplies, so every box's counts.
/** Whether a tray, row or pane head can take a drop: shown, takes the pointer, not see-through. */
export function IsReachable(styles)
{
    const { unreachable } = drag;
    const [region] = styles;
    const takesPointer = region.pointerEvents !== unreachable.pointerEvents
        && region.visibility !== unreachable.visibility;
    return takesPointer && styles.every(style => Number(style.opacity) > unreachable.opacity);
}

/** The stored place after `visibleBefore` drawn items: before the next one, else after the last. */
export function StoredSlot(items, visibleBefore, key)
{
    if (items.length === NONE)
    {
        return NONE;
    }
    return visibleBefore >= items.length
        ? items[items.length - ONE][key] + ONE
        : items[visibleBefore][key];
}

/** How many drawn items sit before the stored place `stored` (the reverse of StoredSlot). */
export function VisibleSlot(items, stored, key)
{
    return items.filter(item => item[key] < stored).length;
}

/** The stored index the pointer is at: hidden bars keep their place in the stored list. */
export function InsertIndex(bars, point, vertical)
{
    const before = bars.filter(bar => isBefore(bar, point, vertical)).length;
    return StoredSlot(bars, before, drag.placeKeys.index);
}

// Measure marks what a hidden or collapsed region holds (IsReachable); none of it takes a drop.
function isOpen(region)
{
    return region.reachable !== false;
}

function paneTarget(point, geometry)
{
    const head = geometry.paneHeads
        .filter(isOpen)
        .find(candidate => contains(candidate.rect, point));
    return head && {
        kind: ToolbarTargetKinds.Pane,
        paneId: head.paneId,
        index: InsertIndex(head.bars, point, false),
    };
}

function rowTarget(point, edgeName, edge)
{
    if (!isOpen(edge))
    {
        return null;
    }
    const found = edge.rows
        .filter(isOpen)
        .find(candidate => contains(candidate.rect, point));
    return found && {
        kind: ToolbarTargetKinds.Edge,
        edge: edgeName,
        row: found.row,
        index: InsertIndex(found.bars, point, edge.vertical),
    };
}

function newRowTarget(point, edgeName, edge)
{
    const nearTray = isOpen(edge)
        && isDrawn(edge.rect)
        && contains(inflated(edge.rect, drag.newRowBandPx), point);
    if (!nearTray)
    {
        return null;
    }
    const pointer = edge.vertical
        ? point.x
        : point.y;
    const rows = edge.rows.filter(isOpen);
    const before = rows.filter(row => middleOf(row.rect, !edge.vertical) < pointer);
    return {
        kind: ToolbarTargetKinds.NewRow,
        edge: edgeName,
        row: StoredSlot(rows, before.length, drag.placeKeys.row),
    };
}

function eachEdge(geometry, find)
{
    for (const name of edges)
    {
        const found = find(name, geometry.edges[name]);
        if (found)
        {
            return found;
        }
    }
    return null;
}

function frameBandTarget(point, frame)
{
    const bands = [
        [edgeNames.bottom, point.y >= frame.bottom - drag.edgeBandPx],
        [edgeNames.left, point.x <= frame.left + drag.edgeBandPx],
        [edgeNames.right, point.x >= frame.right - drag.edgeBandPx],
    ];
    const hit = bands.find(([, inside]) => inside);
    return hit && { edge: hit[FIRST] };
}

function clamp(value, low, high)
{
    return Math.max(low, Math.min(value, Math.max(low, high)));
}

function floatTarget(point, geometry)
{
    const { frame, grab, size } = geometry;
    const zoom = geometry.zoom || ONE;
    const width = frame.right - frame.left;
    const height = frame.bottom - frame.top;
    // Measured in viewport pixels; the float is placed in the zoomed frame's own pixels.
    const left = clamp(point.x - grab.x - frame.left, NONE, width - size.width);
    const top = clamp(point.y - grab.y - frame.top, NONE, height - size.height);
    return {
        kind: ToolbarTargetKinds.Float,
        x: left / zoom,
        y: top / zoom,
    };
}

/** The MoveToolbar target for a pointer at { x, y } over the measured geometry. */
export function ResolveToolbarDrop(point, geometry)
{
    const pane = paneTarget(point, geometry);
    if (pane)
    {
        return pane;
    }
    const inRow = eachEdge(geometry, (name, edge) => rowTarget(point, name, edge));
    if (inRow)
    {
        return inRow;
    }
    const nearTray = eachEdge(geometry, (name, edge) => newRowTarget(point, name, edge));
    if (nearTray)
    {
        return nearTray;
    }
    const band = frameBandTarget(point, geometry.frame);
    if (band && isOpen(geometry.edges[band.edge]))
    {
        const bandRows = geometry.edges[band.edge].rows;
        return {
            kind: ToolbarTargetKinds.NewRow,
            edge: band.edge,
            row: StoredSlot(bandRows, bandRows.length, drag.placeKeys.row),
        };
    }
    return floatTarget(point, geometry);
}
