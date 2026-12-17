// The text box (the rules layer) as a rectangle in cqw, and what a hand edit changes: a move, a
// corner or edge resize, a scale. Pure: callers pass the rectangle and the snap and get back the
// new rectangle and the field writes that store it.
import { SnapToGrid } from './snapGrid.js';
import words from './boxHandleEdit.json' with { type: 'json' };

const { sides, rectKeys, edgeKeys } = words;

function rounded(value)
{
    return Math.round(value * words.decimals) / words.decimals;
}

function isSet(value)
{
    return value !== undefined && value !== null && value !== words.blank;
}

/** The inset on each side of a fit: its own value, else the shared `all`, else zero. */
export function InsetStart(fit)
{
    const inset = fit[words.insetKey] ?? {};
    const shared = Number(inset[words.allKey]) || 0;
    return Object.fromEntries(Object.values(sides).map((side) => [
        side,
        isSet(inset[side])
            ? Number(inset[side])
            : shared,
    ]));
}

// The shift of one axis: the near or far edge, whichever lands closer to a snap line; none when
// the axis did not move, so a vertical drag never nudges the left side.
function snappedShift(near, far, delta, snapOff)
{
    if (delta === 0)
    {
        return 0;
    }
    const nearShift = SnapToGrid(near + delta, [], snapOff) - near;
    const farShift = SnapToGrid(far + delta, [], snapOff) - far;
    const nearOff = Math.abs(nearShift - delta);
    const farOff = Math.abs(farShift - delta);
    return farOff < nearOff
        ? farShift
        : nearShift;
}

/** The rectangle after a move: the edge nearest a snap line lands on it unless snapping is off. */
export function RectAfterMove(rect, delta, snapOff)
{
    const shiftX = snappedShift(rect.L, rect.R, delta.x, snapOff);
    const shiftY = snappedShift(rect.T, rect.B, delta.y, snapOff);
    return {
        L: rect.L + shiftX,
        T: rect.T + shiftY,
        R: rect.R + shiftX,
        B: rect.B + shiftY,
    };
}

// A resize that would leave the box too small on an axis is ignored on that axis.
function keepsMinimum(rect, now)
{
    const kept = { ...now };
    if (now.R - now.L < words.minBoxCqw)
    {
        Object.assign(kept, { L: rect.L, R: rect.R });
    }
    if (now.B - now.T < words.minBoxCqw)
    {
        Object.assign(kept, { T: rect.T, B: rect.B });
    }
    return kept;
}

/** The rectangle after dragging a corner or edge handle (n, s, e, w, ne, nw, se, sw). */
export function RectAfterResize(rect, handle, delta, snapOff)
{
    const now = { ...rect };
    words.edges[handle].forEach((edge) =>
    {
        const key = edgeKeys[edge];
        const shift = words.horizontalEdges.includes(edge)
            ? delta.x
            : delta.y;
        now[key] = shift === 0
            ? rect[key]
            : SnapToGrid(rect[key] + shift, [], snapOff);
    });
    return keepsMinimum(rect, now);
}

/** The rectangle after growing every dimension by a factor from its top left. */
export function RectAfterScale(rect, factor, snapOff)
{
    const delta = {
        x: (rect.R - rect.L) * (factor - 1),
        y: (rect.B - rect.T) * (factor - 1),
    };
    return RectAfterResize(rect, words.scaleHandle, delta, snapOff);
}

/** The rectangle moved by a shift, as a group scale places a part relative to its anchor. */
export function RectAfterShift(rect, shift)
{
    return {
        L: rect.L + shift.x,
        T: rect.T + shift.y,
        R: rect.R + shift.x,
        B: rect.B + shift.y,
    };
}

function insetWrites(start, rect, now)
{
    const next = {
        [sides.left]: start.left + (now.L - rect.L),
        [sides.top]: start.top + (now.T - rect.T),
        [sides.right]: start.right - (now.R - rect.R),
        [sides.bottom]: start.bottom - (now.B - rect.B),
    };
    return Object.entries(next).map(([side, value]) => [
        [words.insetKey, side].join(words.pathJoin),
        rounded(value),
    ]);
}

function rectWrites(now)
{
    const units = words.unitsPerCqw;
    return [
        [rectKeys.x, rounded(now.L * units)],
        [rectKeys.y, rounded(now.T * units)],
        [rectKeys.w, rounded((now.R - now.L) * units)],
        [rectKeys.h, rounded((now.B - now.T) * units)],
    ];
}

/**
 * The field writes that store the new rectangle in a layer fit: [path under the fit, value].
 * @param {object} fit The fit as stored (fitTo, inset, x, y, w, h).
 * @param {object} insets InsetStart(fit), taken when the drag began.
 * @param {object} rect The rectangle when the drag began.
 * @param {object} now The rectangle now.
 */
export function FitWrites(fit, insets, rect, now)
{
    return fit[words.fitToKey]
        ? insetWrites(insets, rect, now)
        : rectWrites(now);
}
