// Where a dragged toolbar would land: the pointer and the measured boxes in, a MoveToolbar target
// out. Pure: the drag measures the boxes (plain { left, top, right, bottom }) and calls this.
import rowB from '../config/rowB.json' with { type: 'json' };
import { ToolbarTargetKinds } from './toolbarsModel.js';

const { drag, edges } = rowB.toolbars;
const FIRST = 0;
const NONE = 0;
const HALF = 2;
const BOTTOM_EDGE = edges[1];
const LEFT_EDGE = edges[2];
const RIGHT_EDGE = edges[3];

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

/** The slot among the bars the pointer is at: how many bars sit before it. */
export function InsertIndex(bars, point, vertical)
{
    return bars.filter(bar => isBefore(bar, point, vertical)).length;
}

function paneTarget(point, geometry)
{
    const head = geometry.paneHeads.find(candidate => contains(candidate.rect, point));
    return head && {
        kind: ToolbarTargetKinds.Pane,
        paneId: head.paneId,
        index: InsertIndex(head.bars, point, false),
    };
}

function rowTarget(point, edgeName, edge)
{
    const row = edge.rows.findIndex(candidate => contains(candidate.rect, point));
    return row >= NONE && {
        kind: ToolbarTargetKinds.Edge,
        edge: edgeName,
        row,
        index: InsertIndex(edge.rows[row].bars, point, edge.vertical),
    };
}

function newRowTarget(point, edgeName, edge)
{
    const nearTray = isDrawn(edge.rect)
        && contains(inflated(edge.rect, drag.newRowBandPx), point);
    if (!nearTray)
    {
        return null;
    }
    const pointer = edge.vertical
        ? point.x
        : point.y;
    const before = edge.rows.filter(row => middleOf(row.rect, !edge.vertical) < pointer);
    return {
        kind: ToolbarTargetKinds.NewRow,
        edge: edgeName,
        row: before.length,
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
        [BOTTOM_EDGE, point.y >= frame.bottom - drag.edgeBandPx],
        [LEFT_EDGE, point.x <= frame.left + drag.edgeBandPx],
        [RIGHT_EDGE, point.x >= frame.right - drag.edgeBandPx],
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
    const width = frame.right - frame.left;
    const height = frame.bottom - frame.top;
    return {
        kind: ToolbarTargetKinds.Float,
        x: clamp(point.x - grab.x - frame.left, NONE, width - size.width),
        y: clamp(point.y - grab.y - frame.top, NONE, height - size.height),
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
    if (band)
    {
        return {
            kind: ToolbarTargetKinds.NewRow,
            edge: band.edge,
            row: geometry.edges[band.edge].rows.length,
        };
    }
    return floatTarget(point, geometry);
}
