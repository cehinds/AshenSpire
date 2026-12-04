// The maths of a floating window's rectangle: keeping it on screen, moving it, resizing it from
// a handle, and placing a new one under the pointer. Pure, no DOM, no listeners.
import workspace from './dockWorkspace.json' with { type: 'json' };
import { Clamp } from './dockNodes.js';

const FLOAT = workspace.float;

/** The rect with its size within the limits and enough of it left on screen to grab. */
export function ClampFloatRect(rect, bounds, limits = FLOAT)
{
    const width = Clamp(
        rect.width,
        limits.minWidthPx,
        Math.max(bounds.width, limits.minWidthPx),
    );
    const height = Clamp(
        rect.height,
        limits.minHeightPx,
        Math.max(bounds.height, limits.minHeightPx),
    );
    return {
        left: Clamp(rect.left, limits.minVisiblePx - width, bounds.width - limits.minVisiblePx),
        top: Clamp(rect.top, 0, Math.max(bounds.height - limits.titleHeightPx, 0)),
        width,
        height,
    };
}

/** The rect moved by the pointer's travel, kept on screen. */
export function MoveFloatRect(rect, travel, bounds)
{
    return ClampFloatRect(
        {
            ...rect,
            left: rect.left + travel.x,
            top: rect.top + travel.y,
        },
        bounds,
    );
}

// A size below the minimum stops growing; a handle on the left or top keeps the far edge put.
function resizedAxis(start, size, minimum, movesStart)
{
    const kept = Math.max(size, minimum);
    return {
        start: movesStart
            ? start.origin + start.size - kept
            : start.origin,
        size: kept,
    };
}

/** The rect resized from a handle by the pointer's travel, within the limits and on screen. */
export function ResizeFloatRect(rect, handleName, travel, bounds, limits = FLOAT)
{
    const handle = limits.handles[handleName];
    const horizontal = resizedAxis(
        {
            origin: rect.left,
            size: rect.width,
        },
        rect.width + travel.x * handle.width,
        limits.minWidthPx,
        handle.x !== 0,
    );
    const vertical = resizedAxis(
        {
            origin: rect.top,
            size: rect.height,
        },
        rect.height + travel.y * handle.height,
        limits.minHeightPx,
        handle.y !== 0,
    );
    return ClampFloatRect(
        {
            left: horizontal.start,
            top: vertical.start,
            width: horizontal.size,
            height: vertical.size,
        },
        bounds,
        limits,
    );
}

/** A new window's rect with the pointer on its title; `area` is the workspace's client rect. */
export function FloatRectAt(point, area, limits = FLOAT)
{
    return ClampFloatRect(
        {
            left: point.x - area.left - limits.defaultWidthPx * limits.pointerOffsetX,
            top: point.y - area.top - limits.pointerOffsetY,
            width: limits.defaultWidthPx,
            height: limits.defaultHeightPx,
        },
        area,
        limits,
    );
}
