// The overlay over the frame: the labels (a circle per area, a tag per part), the pane and section
// outlines and the unwired-control outlines. It measures the live layout, so it follows every
// move, and only the labels take clicks.
import debug from '../config/debug.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomTag } from '../../kit/dom.js';
import { El, Pixels } from '../kit/el.js';
import { KitFrame, KitZoom } from '../kit/kitHost.js';
import { BindStateMenu } from '../topbar/stateMenu.js';
import { IsToggleOn } from './debugState.js';
import {
    DrawnKeys,
    LabelEntries,
} from './labelModel.js';
import { PopoverRows } from './labelPopover.js';

const { overlay } = debug;
const { classes } = overlay;
const labelButtons = new Map();
let layerNode = null;

function isShown(node, frameBox)
{
    const box = node.getBoundingClientRect();
    const big = box.width >= overlay.minBoxPx && box.height >= overlay.minBoxPx;
    if (!big || !node.checkVisibility({ visibilityProperty: true }))
    {
        return false;
    }
    const centreX = box.left + box.width / 2;
    const centreY = box.top + box.height / 2;
    const inside = centreX >= frameBox.left && centreX <= frameBox.right
        && centreY >= frameBox.top && centreY <= frameBox.bottom;
    const hit = inside
        ? document.elementFromPoint(centreX, centreY)
        : null;
    return Boolean(hit) && (node.contains(hit) || hit.contains(node));
}

function ensureLayer(frame)
{
    if (!layerNode?.isConnected)
    {
        layerNode = El(DomTag.Div, classes.layer);
        layerNode.id = overlay.layerId;
        frame.append(layerNode);
    }
    return layerNode;
}

function place(node, left, top)
{
    node.style.left = Pixels(left);
    node.style.top = Pixels(top);
}

function regionSpot(box, frameBox, zoom)
{
    const left = (box.left - frameBox.left) / zoom;
    const atEdge = left < overlay.frameEdgePx;
    const band = Math.min(box.height / zoom, overlay.regionBandPx);
    return {
        left: atEdge
            ? overlay.regionInsetPx
            : left - overlay.regionSizePx / 2,
        top: (box.top - frameBox.top) / zoom + band / 2 - overlay.regionSizePx / 2,
    };
}

function partSpot(box, frameBox, zoom)
{
    const above = (box.top - frameBox.top) / zoom > overlay.partHeightPx + overlay.partGapPx;
    return {
        left: Math.max(0, (box.left - frameBox.left) / zoom),
        top: above
            ? (box.top - frameBox.top) / zoom - overlay.partHeightPx - overlay.partGapPx
            : (box.bottom - frameBox.top) / zoom + overlay.partGapPx,
    };
}

function isTopLevel(entry)
{
    return entry.parentKey === null;
}

function labelButton(entry)
{
    let button = labelButtons.get(entry.key);
    if (!button)
    {
        const className = isTopLevel(entry)
            ? classes.region
            : classes.part;
        button = El(DomTag.Button, className, entry.code);
        BindStateMenu(button, () => PopoverRows(button.entry, button.labelNode));
        labelButtons.set(entry.key, button);
    }
    button.entry = entry;
    button.textContent = entry.code;
    button.title = `${entry.code} ${entry.name}`;
    return button;
}

function drawableEntries(frameBox)
{
    const drawn = DrawnKeys();
    return LabelEntries().filter((entry) => drawn.has(entry.key) && entry.node?.isConnected)
        .filter((entry) => isShown(entry.node, frameBox));
}

function drawLabels(layer, frameBox, zoom)
{
    const alive = new Set();
    drawableEntries(frameBox).forEach((entry) =>
    {
        const button = labelButton(entry);
        button.labelNode = entry.node;
        const box = entry.node.getBoundingClientRect();
        const spot = isTopLevel(entry)
            ? regionSpot(box, frameBox, zoom)
            : partSpot(box, frameBox, zoom);
        place(button, spot.left, spot.top);
        layer.append(button);
        alive.add(entry.key);
    });
    [...labelButtons.keys()].filter((key) => !alive.has(key)).forEach((key) =>
    {
        labelButtons.get(key).remove();
        labelButtons.delete(key);
    });
}

function drawBox(layer, spot)
{
    const box = El(DomTag.Div, `${classes.box} ${spot.className}`);
    box.style.left = Pixels(spot.left);
    box.style.top = Pixels(spot.top);
    box.style.width = Pixels(spot.width);
    box.style.height = Pixels(spot.height);
    if (spot.text)
    {
        box.append(El(DomTag.Span, classes.boxTag, spot.text));
    }
    layer.append(box);
}

function boxSpot(node, frameBox, zoom, extra)
{
    const box = node.getBoundingClientRect();
    return {
        left: (box.left - frameBox.left) / zoom,
        top: (box.top - frameBox.top) / zoom,
        width: box.width / zoom,
        height: box.height / zoom,
        ...extra,
    };
}

function drawPanes(frame, layer, frameBox, zoom)
{
    frame.querySelectorAll(overlay.paneSelector).forEach((node) =>
    {
        if (isShown(node, frameBox))
        {
            drawBox(layer, boxSpot(node, frameBox, zoom, {
                className: classes.pane,
                text: node.dataset[overlay.paneAttribute],
            }));
        }
    });
}

function drawUnwired(frame, layer, frameBox, zoom)
{
    const notWired = StudioText('workspace.notWired');
    frame.querySelectorAll(overlay.titleSelector).forEach((node) =>
    {
        if (node.title.includes(notWired) && isShown(node, frameBox))
        {
            drawBox(layer, boxSpot(node, frameBox, zoom, { className: classes.unwired }));
        }
    });
}

function clearLayer()
{
    layerNode?.remove();
    layerNode = null;
    labelButtons.clear();
}

/** True while any overlay toggle is on. */
export function OverlayWanted()
{
    return ['showLabels', 'outlineSections', 'highlightUnwired'].some(IsToggleOn);
}

/** The element the layer draws on, so observers can ignore its own changes. */
export function OverlayNode()
{
    return layerNode;
}

/** Draws the overlay again from the live layout (or removes it when nothing is on). */
export function RefreshOverlay()
{
    const frame = KitFrame();
    if (!frame || !OverlayWanted())
    {
        clearLayer();
        return;
    }
    const layer = ensureLayer(frame);
    layer.replaceChildren();
    const frameBox = frame.getBoundingClientRect();
    const zoom = KitZoom();
    if (IsToggleOn('outlineSections'))
    {
        drawPanes(frame, layer, frameBox, zoom);
    }
    if (IsToggleOn('highlightUnwired'))
    {
        drawUnwired(frame, layer, frameBox, zoom);
    }
    if (IsToggleOn('showLabels'))
    {
        drawLabels(layer, frameBox, zoom);
    }
}
