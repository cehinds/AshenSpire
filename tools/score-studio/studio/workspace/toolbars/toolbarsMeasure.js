// Measures the page for a toolbar drag: the frame, each tray's rows and bars, and the pane heads
// that can take a toolbar. Plain { left, top, right, bottom } boxes for the pure resolver.
import render from '../config/panelsRender.json' with { type: 'json' };
import rowB from '../config/rowB.json' with { type: 'json' };
import { KitZoom } from '../kit/kitHost.js';
import { IsReachable } from './toolbarsDropTarget.js';
import { ToolbarHost } from './toolbarsRender.js';

const { toolbars } = rowB;
const { drag, attributes, edges, edgeNames, verticalEdges } = toolbars;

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

// Each drawn item keeps its place among all of them, hidden ones too, so a drop names the
// position MoveToolbar reads from the stored placement.
function drawnWithPlace(nodes, key, describe)
{
    return nodes
        .map((node, place) => ({ node, place }))
        .filter(({ node }) => isDrawn(node))
        .map(({ node, place }) => ({
            ...describe(node),
            [key]: place,
        }));
}

// The computed styles of an element and every box above it, up to and with the frame.
function stylesUpTo(element, frame)
{
    const styles = [];
    for (let node = element; node && frame.contains(node); node = node.parentElement)
    {
        styles.push(getComputedStyle(node));
    }
    return styles;
}

// Whether a drop may land on this element: shown, takes the pointer, nothing above it see-through.
function isReachableIn(element, frame)
{
    return IsReachable(stylesUpTo(element, frame));
}

function barsOf(row)
{
    const nodes = [...row.querySelectorAll(toolbars.selectors.rowBars)];
    return drawnWithPlace(nodes, drag.placeKeys.index, bar => ({
        id: bar.getAttribute(attributes.toolbar),
        rect: RectOf(bar),
    }));
}

function rowsOf(host, frame)
{
    const nodes = [...host.querySelectorAll(drag.trayRowSelector)];
    return drawnWithPlace(nodes, drag.placeKeys.row, row => ({
        rect: RectOf(row),
        reachable: isReachableIn(row, frame),
        bars: barsOf(row),
    }));
}

// Where an empty tray would open: its own box, or the edge of the body or status bar.
function anchorOf(edge, host)
{
    const body = document.getElementById(drag.bodyId);
    if (edge === edgeNames.bottom)
    {
        return RectOf(document.getElementById(drag.statusBarId)).top;
    }
    if (edge === edgeNames.left)
    {
        return RectOf(body).left;
    }
    return edge === edgeNames.top
        ? RectOf(host).top
        : RectOf(body).right;
}

function edgeGeometry(edge, frame)
{
    const host = ToolbarHost(edge);
    return {
        rect: RectOf(host),
        reachable: isReachableIn(host, frame),
        vertical: verticalEdges.includes(edge),
        anchor: anchorOf(edge, host),
        rows: rowsOf(host, frame),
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
            reachable: isReachableIn(head, frame),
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
        zoom: KitZoom(),
        grab,
        size,
        edges: Object.fromEntries(edges.map(edge => [edge, edgeGeometry(edge, frame)])),
        paneHeads: paneHeadsOf(frame),
    };
}
