// Pure geometry for card-face gestures: move, resize, pinned offsets and snapping. Rects are
// { x, y, w, h } in % of the card face. No DOM; the gesture wiring calls these each pointer move.
import config from './config/gestureGeometry.json' with { type: 'json' };

const AXES = config.axes;
const AXIS_NAMES = Object.keys(AXES);
const [AXIS_X, AXIS_Y] = AXIS_NAMES;
const {
    low: MODE_LOW,
    high: MODE_HIGH,
    centre: MODE_CENTRE,
} = config.modes;
const HALF = config.halfDivisor;

function clamp(value, low, high)
{
    return Math.max(low, Math.min(value, Math.max(low, high)));
}

function boundsRange(bounds, axis)
{
    if (!bounds)
    {
        return { low: -Infinity, high: Infinity };
    }
    const { pos, size } = AXES[axis];
    return { low: bounds[pos], high: bounds[pos] + bounds[size] };
}

/** Moves a rect by the deltas, kept fully inside bounds; w and h never change. */
export function MoveRect(start, dx, dy, bounds)
{
    const moved = { x: start.x + dx, y: start.y + dy, w: start.w, h: start.h };
    if (!bounds)
    {
        return moved;
    }
    const xRange = boundsRange(bounds, AXIS_X);
    const yRange = boundsRange(bounds, AXIS_Y);
    moved.x = clamp(moved.x, xRange.low, xRange.high - start.w);
    moved.y = clamp(moved.y, yRange.low, yRange.high - start.h);
    return moved;
}

function axisMode(direction, fromCentre)
{
    if (fromCentre || direction === 0)
    {
        return MODE_CENTRE;
    }
    return direction > 0
        ? MODE_LOW
        : MODE_HIGH;
}

function requestedSize(start, axis, direction, delta, fromCentre)
{
    const size = start[AXES[axis].size];
    const factor = fromCentre
        ? HALF
        : 1;
    return size + direction * delta * factor;
}

function maxSize(start, axis, mode, bounds)
{
    const { pos, size } = AXES[axis];
    const range = boundsRange(bounds, axis);
    const low = start[pos];
    const high = low + start[size];
    const centre = low + start[size] / HALF;
    if (mode === MODE_LOW)
    {
        return range.high - low;
    }
    if (mode === MODE_HIGH)
    {
        return high - range.low;
    }
    return HALF * Math.min(centre - range.low, range.high - centre);
}

function positionFor(start, axis, mode, size)
{
    const { pos, size: sizeKey } = AXES[axis];
    const low = start[pos];
    const high = low + start[sizeKey];
    if (mode === MODE_LOW)
    {
        return low;
    }
    if (mode === MODE_HIGH)
    {
        return high - size;
    }
    return (low + high) / HALF - size / HALF;
}

function aspectSizes(request, start, limits, ratio)
{
    const scale = Math.max(request.x / start.w, request.y / start.h);
    const lowest = Math.max(limits.x.min, limits.y.min * ratio);
    const highest = Math.min(limits.x.max, limits.y.max * ratio);
    const width = clamp(start.w * scale, lowest, highest);
    return { x: width, y: width / ratio };
}

function plainSizes(request, start, limits, handle)
{
    const sizes = {};
    for (const axis of AXIS_NAMES)
    {
        const unchanged = handle[axis] === 0;
        sizes[axis] = unchanged
            ? start[AXES[axis].size]
            : clamp(request[axis], limits[axis].min, limits[axis].max);
    }
    return sizes;
}

function resizeSizes(start, handle, dx, dy, options, limits)
{
    const deltas = { x: dx, y: dy };
    const request = {};
    for (const axis of AXIS_NAMES)
    {
        request[axis] = requestedSize(start, axis, handle[axis], deltas[axis], options.fromCentre);
    }
    if (!options.keepAspect)
    {
        return plainSizes(request, start, limits, handle);
    }
    const driven = {
        x: handle.x === 0
            ? start.w
            : request.x,
        y: handle.y === 0
            ? start.h
            : request.y,
    };
    return aspectSizes(driven, start, limits, start.w / start.h);
}

/** Resizes a rect by dragging a handle; only that handle's edges move, and it never inverts. */
export function ResizeRect(start, handleName, dx, dy, options = {})
{
    const handle = config.handles[handleName];
    const modes = {};
    const limits = {};
    for (const axis of AXIS_NAMES)
    {
        modes[axis] = axisMode(handle[axis], options.fromCentre);
        const min = options[AXES[axis].minKey] ?? config.minSizePct;
        limits[axis] = { min, max: Math.max(min, maxSize(start, axis, modes[axis], options.bounds)) };
    }
    const sizes = resizeSizes(start, handle, dx, dy, options, limits);
    return {
        x: positionFor(start, AXIS_X, modes.x, sizes.x),
        y: positionFor(start, AXIS_Y, modes.y, sizes.y),
        w: sizes.x,
        h: sizes.y,
    };
}

/** Shifts pin edge offsets with a move, opposite edges by the same delta; absent edges stay absent. */
export function MovePins(pins, dx, dy)
{
    const deltas = { x: dx, y: dy };
    const moved = { ...pins };
    for (const [edge, rule] of Object.entries(config.pinEdges))
    {
        if (pins[edge] !== undefined && pins[edge] !== null)
        {
            moved[edge] = pins[edge] + rule.sign * deltas[rule.axis];
        }
    }
    return moved;
}

function targetValue(target)
{
    return typeof target === config.numberType
        ? target
        : target.value;
}

function nearestTarget(value, targets)
{
    let best = null;
    for (const target of targets)
    {
        const distance = Math.abs(targetValue(target) - value);
        if (best === null || distance < best.distance)
        {
            best = { target, distance };
        }
    }
    return best;
}

function targetGuide(target)
{
    const detail = typeof target === config.numberType
        ? {}
        : target;
    return { ...detail, type: config.guideKinds.target, at: targetValue(target) };
}

/** Snaps a delta to the nearest target within the threshold, else to the grid. Returns { delta, guide }. */
export function SnapDelta(value, step, threshold, targets = [])
{
    const limit = threshold ?? config.snapThresholdPct;
    const near = nearestTarget(value, targets);
    if (near && near.distance <= limit)
    {
        return { delta: targetValue(near.target), guide: targetGuide(near.target) };
    }
    if (step > 0)
    {
        const snapped = Math.round(value / step) * step;
        if (Math.abs(snapped - value) <= limit)
        {
            return { delta: snapped, guide: { type: config.guideKinds.grid, at: snapped } };
        }
    }
    return { delta: value, guide: null };
}
