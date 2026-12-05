// The one drop mark of a toolbar drag: the box (in page pixels) and the kind of mark that shows
// where a target would land. Pure: it reads the same measured geometry the resolver reads.
import rowB from '../config/rowB.json' with { type: 'json' };
import { VisibleSlot } from './toolbarsDropTarget.js';
import { ToolbarTargetKinds } from './toolbarsModel.js';

const { drag } = rowB.toolbars;
const { markKinds, markThicknessPx, markGapPx } = drag;
const HALF = 2;
const FIRST = 0;
const ONE = 1;

function width(rect)
{
    return rect.right - rect.left;
}

function height(rect)
{
    return rect.bottom - rect.top;
}

function slotPosition(bars, index, vertical)
{
    const startKey = vertical
        ? 'top'
        : 'left';
    const endKey = vertical
        ? 'bottom'
        : 'right';
    if (index >= bars.length)
    {
        return bars[bars.length - 1].rect[endKey] + markGapPx / HALF;
    }
    if (index === FIRST)
    {
        return bars[FIRST].rect[startKey] - markGapPx / HALF;
    }
    return (bars[index - 1].rect[endKey] + bars[index].rect[startKey]) / HALF;
}

function insertMark(row, index, vertical)
{
    const at = slotPosition(row.bars, index, vertical) - markThicknessPx / HALF;
    return vertical
        ? {
            kind: markKinds.insert,
            left: row.rect.left,
            top: at,
            width: width(row.rect),
            height: markThicknessPx,
        }
        : {
            kind: markKinds.insert,
            left: at,
            top: row.rect.top,
            width: markThicknessPx,
            height: height(row.rect),
        };
}

function lineAt(edge, frame, position)
{
    const span = edge.rect && width(edge.rect) > FIRST
        ? edge.rect
        : frame;
    const lineStart = position - markThicknessPx / HALF;
    return edge.vertical
        ? {
            kind: markKinds.line,
            left: lineStart,
            top: span.top,
            width: markThicknessPx,
            height: height(span),
        }
        : {
            kind: markKinds.line,
            left: span.left,
            top: lineStart,
            width: width(span),
            height: markThicknessPx,
        };
}

function newRowPosition(edge, row)
{
    const axisStart = edge.vertical
        ? 'left'
        : 'top';
    const axisEnd = edge.vertical
        ? 'right'
        : 'bottom';
    if (edge.rows.length === FIRST)
    {
        return edge.anchor;
    }
    if (row >= edge.rows.length)
    {
        return edge.rows[edge.rows.length - 1].rect[axisEnd] + markGapPx;
    }
    if (row === FIRST)
    {
        return edge.rows[FIRST].rect[axisStart] - markGapPx;
    }
    return (edge.rows[row - 1].rect[axisEnd] + edge.rows[row].rect[axisStart]) / HALF;
}

/** The mark box { kind, left, top, width, height } for a resolved target. */
export function ToolbarDropMark(target, geometry)
{
    const { frame } = geometry;
    const zoom = geometry.zoom || ONE;
    if (target.kind === ToolbarTargetKinds.Pane)
    {
        const head = geometry.paneHeads.find(candidate => candidate.paneId === target.paneId);
        return {
            kind: markKinds.pane,
            left: head.rect.left,
            top: head.rect.top,
            width: width(head.rect),
            height: height(head.rect),
        };
    }
    if (target.kind === ToolbarTargetKinds.Edge)
    {
        const edge = geometry.edges[target.edge];
        const row = edge.rows.find(candidate => candidate[drag.placeKeys.row] === target.row);
        const slot = VisibleSlot(row.bars, target.index, drag.placeKeys.index);
        return insertMark(row, slot, edge.vertical);
    }
    if (target.kind === ToolbarTargetKinds.NewRow)
    {
        const edge = geometry.edges[target.edge];
        const visibleRow = VisibleSlot(edge.rows, target.row, drag.placeKeys.row);
        return lineAt(edge, frame, newRowPosition(edge, visibleRow));
    }
    return {
        kind: markKinds.float,
        left: frame.left + target.x * zoom,
        top: frame.top + target.y * zoom,
        width: geometry.size.width,
        height: geometry.size.height,
    };
}
