// Draws the movable toolbars: one bar per group (built once, its controls are Row B's own
// elements), tray rows on the four edges, rows at a pane's head and floating windows. Bars are
// moved between places, never rebuilt, so the search box, filter anchor and history buttons keep
// their bindings (docs/design/studio-movable-toolbars.md).
import render from '../config/panelsRender.json' with { type: 'json' };
import rowB from '../config/rowBConfig.js';
import { StudioText } from '../../../studioText.js';
import { El, Pixels } from '../kit/el.js';
import { ToolbarFilter } from './toolbarContext.js';
import { DrawnPlacement, FittedFloatPosition } from './toolbarsModel.js';
import { DomAttr, DomTag } from '../../kit/dom.js';

const { toolbars, toolbarOrder } = rowB;
const { classes, attributes, textKeys, selectors, groups, edges, topEdge } = toolbars;
const bars = new Map();
const storedSpots = new WeakMap();
let parking = null;
let lastSignature = null;

function byId(id)
{
    return document.getElementById(id);
}

/** The tray element of an edge (the top one is Row B's own #toolbar). */
export function ToolbarHost(edge)
{
    const id = edge === topEdge
        ? rowB.ids.toolbar
        : toolbars.trayIds[edge];
    return byId(id);
}

function buildGrip()
{
    const grip = El(DomTag.Span, classes.grip, toolbars.gripGlyph);
    grip.title = StudioText(textKeys.gripTip);
    return grip;
}

function buildBar(group)
{
    const name = StudioText(textKeys.namePrefix + group.id);
    const bar = El(DomTag.Div, classes.bar);
    bar.setAttribute(attributes.toolbar, group.id);
    bar.setAttribute(DomAttr.role, attributes.roleValue);
    bar.setAttribute(attributes.label, name);
    bar.append(buildGrip());
    return bar;
}

/** Every bar, by toolbar id (empty until the bars are built). */
export function ToolbarBars()
{
    return bars;
}

/** The Row B controls by data-key, wherever they sit now (in a bar or still in the row). */
export function ToolbarControls()
{
    const host = ToolbarHost(topEdge);
    const loose = [...host.querySelectorAll(selectors.barControl)];
    const barred = [...bars.values()]
        .flatMap(bar => [...bar.querySelectorAll(selectors.barControl)]);
    return new Map([...loose, ...barred]
        .map(node => [node.dataset[toolbarOrder.keyAttribute], node]));
}

function ensureBars()
{
    if (bars.size > 0)
    {
        return;
    }
    const row = El(DomTag.Div, classes.row);
    groups.forEach(group =>
    {
        const bar = buildBar(group);
        bars.set(group.id, bar);
        row.append(bar);
    });
    ToolbarHost(topEdge).prepend(row);
}

function keysInOrder(group, order)
{
    return [...group.keys].sort((first, second) => order.indexOf(first) - order.indexOf(second));
}

/** Builds the bars once and puts each group's controls into its bar, in the Customize order. */
export function ArrangeBars(order)
{
    const controls = ToolbarControls();
    ensureBars();
    groups.forEach(group =>
    {
        const bar = bars.get(group.id);
        keysInOrder(group, order)
            .filter(key => controls.has(key))
            .forEach(key => bar.append(controls.get(key)));
    });
}

function allHidden(nodes)
{
    return nodes.length > 0 && nodes.every(node => node.hidden);
}

/** Respect workspace visibility without changing any individual control preferences. */
export function SyncBarVisibility()
{
    const visible = ToolbarFilter();
    const tray = ToolbarHost(topEdge);
    bars.forEach((bar, id) =>
    {
        const controls = [...bar.querySelectorAll(selectors.barControl)];
        bar.hidden = allHidden(controls) || !visible(id, tray.contains(bar));
        const floating = bar.closest(toolbars.drag.floatSelector);
        if (floating)
        {
            floating.hidden = bar.hidden;
        }
    });
    document.querySelectorAll(selectors.rows).forEach(row =>
    {
        row.hidden = allHidden([...row.querySelectorAll(selectors.rowBars)]);
    });
}

function parkingLot()
{
    parking = parking || document.createDocumentFragment();
    return parking;
}

/** Sets the bars inside a part of the page aside before the dock redraws it. */
export function ParkBarsIn(root)
{
    bars.forEach(bar =>
    {
        const row = bar.closest(selectors.paneRow);
        if (row && root.contains(row))
        {
            parkingLot().append(bar);
        }
    });
}

function clearDrawn()
{
    bars.forEach(bar => parkingLot().append(bar));
    document.querySelectorAll(selectors.drawn).forEach(node => node.remove());
}

function buildRow(ids, extraClass)
{
    const row = El(DomTag.Div, classes.row);
    if (extraClass)
    {
        row.classList.add(extraClass);
    }
    ids.forEach(id => row.append(bars.get(id)));
    return row;
}

function drawEdges(placement)
{
    edges.forEach(edge =>
    {
        const host = ToolbarHost(edge);
        if (host)
        {
            host.prepend(...placement[edge].map(ids => buildRow(ids)));
        }
    });
}

function paneNodes(frame)
{
    const nodes = new Map();
    frame.querySelectorAll(render.selectors.anyNode).forEach(node =>
    {
        const id = node.dataset[render.dataKeys.node];
        if (!nodes.has(id))
        {
            nodes.set(id, node);
        }
    });
    return nodes;
}

function drawPanes(paneIds, nodes)
{
    Object.entries(paneIds).forEach(([paneId, ids]) =>
    {
        const node = nodes.get(paneId);
        const row = buildRow(ids, classes.paneRow);
        const head = node.querySelector(selectors.paneHead);
        if (head)
        {
            head.after(row);
            return;
        }
        node.prepend(row);
    });
}

function buildFloat(id, position)
{
    const win = El(DomTag.Div, classes.floatWin);
    storedSpots.set(win, position);
    const title = StudioText(textKeys.namePrefix + id);
    win.append(El(DomTag.Div, classes.floatTitle, title), bars.get(id));
    return win;
}

// Draws a float at its stored spot, moved in by its real size (title strip and padding
// included) so it fits the layer; the stored spot stays as it was dropped.
function keepInside(win, layer)
{
    const size = {
        width: win.offsetWidth,
        height: win.offsetHeight,
    };
    const bounds = {
        width: layer.clientWidth,
        height: layer.clientHeight,
    };
    const spot = FittedFloatPosition(storedSpots.get(win), size, bounds);
    win.style.left = Pixels(spot.x);
    win.style.top = Pixels(spot.y);
}

/** Fits every drawn float into the layer again, after the window or frame changed size. */
export function RefitFloats()
{
    const layer = byId(toolbars.floatsLayerId);
    if (!layer)
    {
        return;
    }
    [...layer.children]
        .filter(win => storedSpots.has(win))
        .forEach(win => keepInside(win, layer));
}

function drawFloats(placement)
{
    const layer = byId(toolbars.floatsLayerId);
    if (!layer)
    {
        return;
    }
    const windows = Object.entries(placement[toolbars.placementKeys.floats])
        .map(([id, position]) => buildFloat(id, position));
    layer.replaceChildren(...windows);
    windows.forEach(win => keepInside(win, layer));
}

function parkedPanes(placement)
{
    const panes = Object.entries(placement[toolbars.placementKeys.panes]);
    const isParked = id => parking.contains(bars.get(id));
    return Object.fromEntries(panes.filter(([, ids]) => ids.some(isParked)));
}

/**
 * Puts every bar where the placement says. When the placement is unchanged it only puts back
 * the bars of pane heads the dock redrew, so the search box and its focus stay where they are.
 */
export function DrawToolbars(frame, placement, isPhone, force)
{
    ensureBars();
    const nodes = paneNodes(frame);
    const drawn = DrawnPlacement(placement, id => nodes.has(id), isPhone);
    const signature = JSON.stringify(drawn);
    const unchanged = !force && signature === lastSignature;
    if (unchanged)
    {
        if (parking?.hasChildNodes())
        {
            drawPanes(parkedPanes(drawn), nodes);
        }
        SyncBarVisibility();
        return;
    }
    lastSignature = signature;
    clearDrawn();
    drawEdges(drawn);
    drawPanes(drawn[toolbars.placementKeys.panes], nodes);
    drawFloats(drawn);
    SyncBarVisibility();
}
