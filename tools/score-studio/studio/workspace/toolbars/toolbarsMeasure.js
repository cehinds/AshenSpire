// Measures the page for a toolbar drag: the frame, each tray's rows and bars, and the pane heads
// that can take a toolbar. Plain { left, top, right, bottom } boxes for the pure resolver.
import render from '../config/panelsRender.json' with { type: 'json' };
import rowB from '../config/rowB.json' with { type: 'json' };
import { ToolbarHost } from './toolbarsRender.js';

const { toolbars } = rowB;
const { drag, attributes, edges, verticalEdges, topEdge } = toolbars;
const BOTTOM_EDGE = edges[1];
const LEFT_EDGE = edges[2];

export function RectOf(element)
{
    const box = element.getBoundingClientRect();
    return {
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
    };
}

function isDrawn(element)
{
    return element.getClientRects().length > 0;
}

function barsOf(row)
{
    return [...row.querySelectorAll(toolbars.selectors.rowBars)]
        .filter(isDrawn)
        .map(bar => ({
            id: bar.getAttribute(attributes.toolbar),
            rect: RectOf(bar),
        }));
}

function rowsOf(host)
{
    return [...host.querySelectorAll(drag.trayRowSelector)]
        .filter(isDrawn)
        .map(row => ({
            rect: RectOf(row),
            bars: barsOf(row),
        }));
}

// Where an empty tray would open: its own box, or the edge of the body or status bar.
function anchorOf(edge, host)
{
    const body = document.getElementById(drag.bodyId);
    if (edge === BOTTOM_EDGE)
    {
        return RectOf(document.getElementById(drag.statusBarId)).top;
    }
    if (edge === LEFT_EDGE)
    {
        return RectOf(body).left;
    }
    return edge === topEdge
        ? RectOf(host).top
        : RectOf(body).right;
}

function edgeGeometry(edge)
{
    const host = ToolbarHost(edge);
    return {
        rect: RectOf(host),
        vertical: verticalEdges.includes(edge),
        anchor: anchorOf(edge, host),
        rows: rowsOf(host),
    };
}

function unionOf(first, second)
{
    return {
        left: Math.min(first.left, second.left),
        top: Math.min(first.top, second.top),
        right: Math.max(first.right, second.right),
        bottom: Math.max(first.bottom, second.bottom),
    };
}

function paneHeadsOf(frame)
{
    return [...frame.querySelectorAll(drag.paneHeadSelector)].map(head =>
    {
        const node = head.parentElement;
        const row = node.querySelector(drag.paneRowSelector);
        const headRect = RectOf(head);
        return {
            paneId: node.dataset[render.dataKeys.node],
            rect: row
                ? unionOf(headRect, RectOf(row))
                : headRect,
            bars: row
                ? barsOf(row)
                : [],
        };
    });
}

/** Everything the resolver needs, measured once: { frame, grab, size, edges, paneHeads }. */
export function MeasureGeometry(grab, size)
{
    const frame = document.querySelector(drag.frameSelector);
    return {
        frame: RectOf(frame),
        grab,
        size,
        edges: Object.fromEntries(edges.map(edge => [edge, edgeGeometry(edge)])),
        paneHeads: paneHeadsOf(frame),
    };
}
