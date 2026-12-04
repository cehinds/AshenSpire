// Where a dragged pane lands: the geometry of the guides, the compass, the drop previews and the
// floating rect, and the model target each guide stands for. Pure: boxes in, boxes and targets out.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import {
    Axes,
    DropTypes,
    PaneConfig,
    ZoneFitConfig,
    Zones,
} from './panelsShared.js';

const {
    guides,
    glyphs,
    wheres,
    halves,
} = dragConfig;
const HALF = 0.5;
const SIDE_LEFT = 'left';
const SIDE_RIGHT = 'right';
const SIDE_TOP = 'top';
const SIDE_BOTTOM = 'bottom';
const WELL_CENTER = 'center';
const WELL_SIDES = [SIDE_LEFT, SIDE_RIGHT, SIDE_TOP, SIDE_BOTTOM];

/** True when the point lies inside the box (edges count). */
export function PointInBox(box, x, y)
{
    return x >= box.left
        && x <= box.left + box.width
        && y >= box.top
        && y <= box.top + box.height;
}

/** A side or the whole of a box: 'left', 'right', 'top', 'bottom' or 'center'. */
export function HalfBox(box, side)
{
    const share = halves[side];
    return {
        left: box.left + box.width * share.left,
        top: box.top + box.height * share.top,
        width: box.width * share.width,
        height: box.height * share.height,
    };
}

/** The box a dock would fill: side docks by px, the bottom by its share of the body. */
export function ZoneBox(zone, bodyBox, sizes, gridBox)
{
    if (zone === Zones.center)
    {
        return gridBox;
    }
    if (zone === Zones.bottom)
    {
        const height = bodyBox.height * sizes.bottom;
        return {
            left: bodyBox.left,
            top: bodyBox.top + bodyBox.height - height,
            width: bodyBox.width,
            height,
        };
    }
    const left = zone === SIDE_LEFT
        ? bodyBox.left
        : bodyBox.left + bodyBox.width - sizes.right;
    return {
        left,
        top: bodyBox.top,
        width: sizes[zone],
        height: bodyBox.height,
    };
}

function guideAt(glyph, left, top, data)
{
    return {
        glyph,
        left,
        top,
        data,
    };
}

/** The three edge guides of the body: left, right and bottom dock. */
export function EdgeGuides(bodyBox)
{
    const { size, edgeInset } = guides;
    const middleTop = bodyBox.top + bodyBox.height * HALF - size * HALF;
    const farEdge = size + edgeInset;
    return [
        guideAt(glyphs.edge.left, bodyBox.left + edgeInset, middleTop, { zone: SIDE_LEFT }),
        guideAt(
            glyphs.edge.right,
            bodyBox.left + bodyBox.width - farEdge,
            middleTop,
            { zone: SIDE_RIGHT },
        ),
        guideAt(
            glyphs.edge.bottom,
            bodyBox.left + bodyBox.width * HALF - size * HALF,
            bodyBox.top + bodyBox.height - farEdge,
            { zone: Zones.bottom },
        ),
    ];
}

/** The five guides over a well group: centre joins its tabs, the sides split it. */
export function WellGuides(groupBox, group)
{
    const centerLeft = groupBox.left + groupBox.width * HALF - guides.size * HALF;
    const centerTop = groupBox.top + groupBox.height * HALF - guides.size * HALF;
    const step = guides.wellStep;
    const places = {
        center: [centerLeft, centerTop],
        left: [centerLeft - step, centerTop],
        right: [centerLeft + step, centerTop],
        top: [centerLeft, centerTop - step],
        bottom: [centerLeft, centerTop + step],
    };
    return [WELL_CENTER, ...WELL_SIDES].map((side) =>
    {
        const [left, top] = places[side];
        return guideAt(glyphs.well[side], left, top, { well: side, wellgroup: group });
    });
}

/** What a well guide drops as: the group's tabs for the centre, else a split on that side. */
export function WellDrop(side, group)
{
    return side === WELL_CENTER
        ? { type: DropTypes.well, group }
        : { type: DropTypes.wellSplit, side, group };
}

/** The slot a drop on a well strip takes and the insert line showing it. */
export function WellStripDrop(tabBoxes, stripBox, x)
{
    const slot = tabBoxes.filter((box) => box.left + box.width * HALF < x).length;
    const before = tabBoxes[slot];
    const last = tabBoxes[tabBoxes.length - 1];
    const lineX = before
        ? before.left
        : (last ? last.left + last.width : stripBox.left);
    return {
        slot,
        line: {
            left: lineX + guides.insertLineOffset,
            top: stripBox.top,
            width: guides.insertLineWidth,
            height: stripBox.height,
        },
    };
}

/** Where the compass of a hovered pane sits: its centre, kept inside a well's left part. */
export function CompassCenter(box, insideWell)
{
    const half = guides.size * HALF;
    const left = insideWell
        ? box.left + Math.min(box.width * guides.wellCompassShare, guides.wellCompassMax)
        : box.left + box.width * HALF - half;
    return {
        left,
        top: box.top + Math.min(box.height, guides.compassHeightCap) * HALF - half,
    };
}

function beforeAfterParts(center, horizontal)
{
    const step = guides.compassStep;
    return horizontal
        ? [
            [glyphs.before.x, center.left - step, center.top, wheres.before],
            [glyphs.after.x, center.left + step, center.top, wheres.after],
        ]
        : [
            [glyphs.before.y, center.left, center.top - step, wheres.before],
            [glyphs.after.y, center.left, center.top + step, wheres.after],
        ];
}

function splitParts(center, horizontal)
{
    const step = guides.compassStep;
    const { split } = glyphs;
    const prefix = wheres.splitPrefix;
    return horizontal
        ? [
            [split.top, center.left, center.top - step, prefix + SIDE_TOP],
            [split.bottom, center.left, center.top + step, prefix + SIDE_BOTTOM],
        ]
        : [
            [split.left, center.left - step, center.top, prefix + SIDE_LEFT],
            [split.right, center.left + step, center.top, prefix + SIDE_RIGHT],
        ];
}

/**
 * The compass buttons for a hovered pane as { glyph, left, top, where }. The flags say what the
 * pane allows: a container to go before or after in, splitting it, going inside it, or joining.
 */
export function CompassParts(center, horizontal, allowed)
{
    const step = guides.compassStep;
    const parts = [];
    if (allowed.owner)
    {
        parts.push(...beforeAfterParts(center, horizontal));
    }
    if (allowed.split)
    {
        parts.push(...splitParts(center, horizontal));
    }
    if (allowed.inside)
    {
        parts.push([glyphs.inside, center.left - step, center.top - step, wheres.inside]);
    }
    if (allowed.tab)
    {
        parts.push([glyphs.tab, center.left, center.top, wheres.tab]);
    }
    return parts.map(([glyph, left, top, where]) => ({
        glyph,
        left,
        top,
        where,
    }));
}

function neighbourDrop(where, dragId, targetId, owner)
{
    const index = owner.list.filter((item) => item !== dragId).indexOf(targetId);
    const after = where === wheres.after;
    return {
        type: DropTypes.stack,
        stack: owner.key,
        slot: after
            ? index + 1
            : index,
    };
}

function neighbourPreview(where, box, horizontal)
{
    const after = where === wheres.after;
    if (horizontal)
    {
        return HalfBox(box, after ? SIDE_RIGHT : SIDE_LEFT);
    }
    return HalfBox(box, after ? SIDE_BOTTOM : SIDE_TOP);
}

/**
 * The drop a picked compass button stands for, with the box to preview it in. pick is
 * { where, targetId }; the pane is in owner ({ list, key } or null) which runs along an axis;
 * bodyBox is the hovered pane's body, which an "inside" drop previews.
 */
export function CompassDrop(pick, dragId, owner, axis, boxes)
{
    const { where, targetId } = pick;
    const horizontal = Boolean(owner) && axis === Axes.x;
    if (where.startsWith(wheres.splitPrefix))
    {
        const side = where.slice(wheres.splitPrefix.length);
        return {
            target: { type: DropTypes.split, node: targetId, side },
            preview: HalfBox(boxes.node, side),
        };
    }
    if (where === wheres.tab)
    {
        return {
            target: { type: DropTypes.tab, node: targetId },
            preview: boxes.node,
        };
    }
    if (where === wheres.inside)
    {
        return {
            target: {
                type: DropTypes.stack,
                stack: targetId,
                slot: PaneConfig.defaultStackSlot,
            },
            preview: boxes.body,
        };
    }
    return {
        target: neighbourDrop(where, dragId, targetId, owner),
        preview: neighbourPreview(where, boxes.node, horizontal),
    };
}

/**
 * Where a floating window lands for a pointer at (x, y): centred on the pointer, snapped to the
 * grid, kept inside the frame and pulled to its edges. frameBox is the frame as drawn (zoomed).
 */
export function FloatRectAt(pointer, frameBox, zoom, size, fit)
{
    const frame = {
        left: frameBox.left,
        top: frameBox.top,
        width: frameBox.width / zoom,
        height: frameBox.height / zoom,
    };
    const unzoomedX = frameBox.left + (pointer.x - frameBox.left) / zoom;
    const unzoomedY = frameBox.top + (pointer.y - frameBox.top) / zoom;
    const grid = fit.snapPx;
    const maxLeft = frame.width - size.w;
    const maxTop = frame.height - size.h;
    let left = Math.round((unzoomedX - frame.left - size.w * HALF) / grid) * grid;
    let top = Math.round((unzoomedY - frame.top - guides.floatGrabY) / grid) * grid;
    left = Math.max(0, Math.min(left, maxLeft));
    top = Math.max(0, Math.min(top, maxTop));
    left = pulledToEdges(left, maxLeft, fit.edgeSnapPx);
    top = maxTop - top < fit.edgeSnapPx
        ? maxTop
        : top;
    return {
        x: left,
        y: top,
        w: size.w,
        h: size.h,
    };
}

function pulledToEdges(left, maxLeft, edgePx)
{
    let pulled = left;
    if (pulled < edgePx)
    {
        pulled = 0;
    }
    return maxLeft - pulled < edgePx
        ? maxLeft
        : pulled;
}

/** A floating rect as the screen box a ghost previews, at the frame's zoom. */
export function FloatPreviewBox(frameBox, rect, zoom)
{
    return {
        left: frameBox.left + rect.x * zoom,
        top: frameBox.top + rect.y * zoom,
        width: rect.w * zoom,
        height: rect.h * zoom,
    };
}

/** The size a pane floats at: its own, or the default float size. */
export function FloatSizeOf(floats, id)
{
    const own = floats[id];
    return own
        ? { w: own.w, h: own.h }
        : { w: ZoneFitConfig.float.width, h: ZoneFitConfig.float.height };
}
