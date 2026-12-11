// A hand gesture over the selected face parts. One part snaps itself; with several, the group's
// top left corner snaps and every part moves by that same delta, each written to its own field.
import { SnapToGrid } from './snapGrid.js';
import words from './groupGesture.json' with { type: 'json' };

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
        x: SnapToGrid(corner.left + delta.x, [], snapOff) - corner.left,
        y: SnapToGrid(corner.top + delta.y, [], snapOff) - corner.top,
    };
    sessions.forEach((session) => session.Move(snapped, { snapOff: true }));
}

/** Scales every session by the same factor. */
export function ScaleSessions(sessions, factor, snapOff)
{
    sessions.forEach((session) => session.Scale(factor, { snapOff }));
}
