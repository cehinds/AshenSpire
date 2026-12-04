// What a pane can be dropped on while it is dragged: the compass around the group under the
// pointer, the guides at the workspace edges, the preview each shows, and the move each makes.
// Pure data in client coordinates, no DOM, no listeners.
import workspace from './dockWorkspace.json' with { type: 'json' };
import { FloatRectAt } from './dockFloatRect.js';

const DROP = workspace.drop;
const ZONES = workspace.zones;
const TARGET_KINDS = workspace.targetKinds;
const FRACTION_WHOLE = 1;
const HALF = DROP.halfShare;
const STEP_PX = DROP.buttonPx + DROP.gapPx;
const COMPASS_ID_PREFIX = 'compass-';
const GUIDE_ID_PREFIX = 'guide-';
const SIDE_SHARES = Object.freeze(
    {
        left: shareOf(0, 0, HALF, FRACTION_WHOLE),
        right: shareOf(HALF, 0, HALF, FRACTION_WHOLE),
        top: shareOf(0, 0, FRACTION_WHOLE, HALF),
        bottom: shareOf(0, HALF, FRACTION_WHOLE, HALF),
    },
);

function shareOf(x, y, width, height)
{
    return {
        x,
        y,
        width,
        height,
    };
}

function contains(rect, point)
{
    const insideX = point.x >= rect.left && point.x <= rect.left + rect.width;
    const insideY = point.y >= rect.top && point.y <= rect.top + rect.height;
    return insideX && insideY;
}

function centredSquare(centre)
{
    return {
        left: centre.x - DROP.buttonPx * HALF,
        top: centre.y - DROP.buttonPx * HALF,
        width: DROP.buttonPx,
        height: DROP.buttonPx,
    };
}

function share(rect, part)
{
    return {
        left: rect.left + rect.width * part.x,
        top: rect.top + rect.height * part.y,
        width: rect.width * part.width,
        height: rect.height * part.height,
    };
}

const NOT_FLOATING = null;

function smallest(groups)
{
    return [...groups].sort((first, second) =>
    {
        return first.rect.width * first.rect.height - second.rect.width * second.rect.height;
    })[0] ?? null;
}

/**
 * The group under the point: in the topmost floating window there when one is, else the smallest
 * docked group. A group's floatOrder is its window's stacking order, or null when it is docked.
 */
export function GroupUnder(groups, point)
{
    const hits = groups.filter((group) => contains(group.rect, point));
    const floating = hits.filter((group) => (group.floatOrder ?? NOT_FLOATING) !== NOT_FLOATING);
    if (!floating.length)
    {
        return smallest(hits);
    }
    const top = Math.max(...floating.map((group) => group.floatOrder));
    return smallest(floating.filter((group) => group.floatOrder === top));
}

function splitTarget(node, side)
{
    return {
        kind: TARGET_KINDS.split,
        node,
        side,
    };
}

function compassHandles(group)
{
    const centre = {
        x: group.rect.left + group.rect.width * HALF,
        y: group.rect.top + group.rect.height * HALF,
    };
    return Object.entries(DROP.compass).map(([key, steps]) =>
    {
        const isCentre = key === DROP.compassCenterKey;
        return {
            id: `${COMPASS_ID_PREFIX}${key}`,
            rect: centredSquare({
                x: centre.x + steps.stepsX * STEP_PX,
                y: centre.y + steps.stepsY * STEP_PX,
            }),
            target: isCentre
                ? { kind: TARGET_KINDS.tab, node: group.id }
                : splitTarget(group.id, key),
            preview: isCentre
                ? group.rect
                : share(group.rect, SIDE_SHARES[key]),
        };
    });
}

// Where a zone lands: its rect while it shows, else a strip of its saved size at its edge.
function zonePreview(geometry, zone)
{
    const shown = geometry.zones[zone];
    if (shown && shown.width > 0 && shown.height > 0)
    {
        return shown;
    }
    const area = geometry.workspace;
    const size = geometry.zoneSizes[zone];
    if (zone === ZONES.left)
    {
        return { ...area, width: size };
    }
    if (zone === ZONES.right)
    {
        return {
            ...area,
            left: area.left + area.width - size,
            width: size,
        };
    }
    if (zone === ZONES.bottom)
    {
        return {
            ...area,
            top: area.top + area.height - size,
            height: size,
        };
    }
    return area;
}

function outerHandles(geometry)
{
    const area = geometry.workspace;
    const inset = DROP.guideInsetPx + DROP.buttonPx * HALF;
    return Object.entries(DROP.outerGuides).map(([zone, place]) =>
    {
        return {
            id: `${GUIDE_ID_PREFIX}${zone}`,
            rect: centredSquare({
                x: area.left + area.width * place.fractionX + place.insetX * inset,
                y: area.top + area.height * place.fractionY + place.insetY * inset,
            }),
            target: { kind: TARGET_KINDS.zone, zone },
            preview: zonePreview(geometry, zone),
        };
    });
}

/**
 * Every handle the pointer could land on: the outer guides, and the compass around the group
 * under it. geometry: { workspace, zones, zoneSizes, groups: [{ id, rect }] } in client pixels.
 */
export function BuildDropHandles(geometry, point)
{
    const group = GroupUnder(geometry.groups, point);
    const compass = group
        ? compassHandles(group)
        : [];
    return [...outerHandles(geometry), ...compass];
}

/** The handle under the point; a compass button wins over a guide beneath it. */
export function HitDropHandle(handles, point)
{
    return [...handles].reverse().find((handle) => contains(handle.rect, point)) ?? null;
}

/** The move a drop makes: the hit handle's target, else a floating window at the pointer. */
export function DropTarget(hit, point, area)
{
    return hit?.target ?? {
        kind: TARGET_KINDS.float,
        rect: FloatRectAt(point, area),
    };
}
