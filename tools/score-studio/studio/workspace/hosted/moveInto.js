// Moves an element without detaching it: Chrome's moveBefore keeps a game frame loaded.
import hosted from '../config/hosted.json' with { type: 'json' };

const { parking } = hosted;

/** Moves the element to the end of the parent; without moveBefore it is a plain append. */
export function MoveInto(parent, element)
{
    const move = parent[parking.moveMethod];
    if (move)
    {
        move.call(parent, element, null);
        return;
    }
    parent.append(element);
}
