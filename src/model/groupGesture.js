// A hand gesture over the selected face parts. One part snaps itself; with several, the group's
// top left corner snaps and every part moves by that same delta, each written to its own field.
import { SnapToGrid } from './snapGrid.js';
import words from './groupGesture.json' with { type: 'json' };

// An axis that did not move stays exactly where it was.
function snappedDelta(start, delta, snapOff)
{
    return delta === 0
        ? 0
        : SnapToGrid(start + delta, [], snapOff) - start;
}

/**
 * Moves every session by a drag.
 * @param {{Move: Function}[]} sessions One per part: Move(delta, options) writes its own field.
 * @param {{left: number, top: number}} corner The group's top left in cqw when the drag began.
 * @param {{x: number, y: number}} delta The drag in cqw.
 * @param {boolean} snapOff True to skip snapping.
 */
export function MoveSessions(sessions, corner, delta, snapOff)
{
    if (sessions.length === words.single)
    {
        sessions[0].Move(delta, { snapOff });
        return;
    }
    const snapped = {
        x: snappedDelta(corner.left, delta.x, snapOff),
        y: snappedDelta(corner.top, delta.y, snapOff),
    };
    sessions.forEach((session) => session.Move(snapped, { snapOff: true }));
}

/**
 * How far a part moves when the group it sits in is scaled about the group's top left, in the
 * unit of its corner (cqw): its distance from the anchor times the growth.
 */
export function ScaleShift(partCorner, anchor, factor)
{
    return {
        x: (partCorner.left - anchor.left) * (factor - 1),
        y: (partCorner.top - anchor.top) * (factor - 1),
    };
}

/**
 * Scales every session by the same factor; with several, each also moves by its shift so the
 * parts keep their places relative to the group's anchor.
 * @param {{Scale: Function}[]} sessions One per part.
 * @param {number} factor The scale factor.
 * @param {boolean} snapOff True to skip snapping.
 * @param {{x: number, y: number}[]} shifts One per session, or none for a single part.
 */
export function ScaleSessions(sessions, factor, snapOff, shifts = [])
{
    sessions.forEach((session, index) => session.Scale(factor, { snapOff }, shifts[index]));
}
