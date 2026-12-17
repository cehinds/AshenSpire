// Writes what a Moveable gesture did to one part: a box part through its frame edges, any other
// part through its driver's own Move and Scale, so the stored fields are the ones the hand
// handles wrote. Moveable already snapped, so the drivers are told to skip their own snapping.
import { BoxDriver, CommitBoxRect } from './boxDriver.js';
import config from './partCommit.json' with { type: 'json' };

const options = { snapOff: true };

function cqwDelta(start, end, face)
{
    const perCqw = face.width / config.cqwPerFace;
    return {
        x: (end.left - start.left) / perCqw,
        y: (end.top - start.top) / perCqw,
    };
}

function scaleFactor(start, end)
{
    const before = start.width + start.height;
    return before
        ? (end.width + end.height) / before
        : config.unit;
}

async function writeMove(session, delta)
{
    if (Math.hypot(delta.x, delta.y) < config.epsilon)
    {
        return;
    }
    await session.Move(delta, options);
}

// A scaled part grows about its anchor (a fraction of its own size); the shift puts the corner
// Moveable held fixed back where it was, so the size and the position are written together.
function scaleShift(start, end, face, anchor)
{
    const [anchorX, anchorY] = anchor;
    const perCqw = face.width / config.cqwPerFace;
    return {
        x: (end.left - start.left + anchorX * (end.width - start.width)) / perCqw,
        y: (end.top - start.top + anchorY * (end.height - start.height)) / perCqw,
    };
}

async function writeScale(session, factor, shift)
{
    if (Math.abs(factor - config.unit) < config.epsilon)
    {
        return;
    }
    await session.Scale(factor, options, shift);
}

/**
 * Writes one part's moved or scaled rectangle once.
 * @param {{entry: object, driver: object, element: Element, start: DOMRect}} item The part.
 * @param {string} action config.actions.move or config.actions.scale.
 * @param {string[]} selectedIds Every part id in the gesture.
 */
export async function CommitPartRect(item, action, selectedIds)
{
    const { entry, driver, element, start } = item;
    const face = element.closest(config.faceSelector);
    const end = element.getBoundingClientRect();
    if (BoxDriver.Handles(entry))
    {
        await CommitBoxRect(entry, face, start, end);
        return;
    }
    const session = await driver.Begin(entry, element, { selectedIds });
    if (action === config.actions.move)
    {
        await writeMove(session, cqwDelta(start, end, face.getBoundingClientRect()));
        return;
    }
    const anchor = driver.ScaleAnchor ?? config.defaultAnchor;
    const shift = scaleShift(start, end, face.getBoundingClientRect(), anchor);
    await writeScale(session, scaleFactor(start, end), shift);
}

/** The action names the commit understands. */
export const PartActions = config.actions;
