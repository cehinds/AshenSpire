// The driver for the text box (the rules layer). Moveable drags the layer on screen; on release
// each moved edge is written once through the part frame API, so a pinned edge changes its offset
// and an unpinned one changes the frame, by exactly the distance the layer moved.
import { MoveEdge } from '../../engineAdapter.js';
import { ResolvePartFrame, WritePartFrame } from '../partFrameApi.js';
import config from './boxDriver.json' with { type: 'json' };

// How far each edge moved, in percent of the card along its own axis (the card is not square).
function edgeDeltas(start, now, face)
{
    const vertical = face.width / face.height;
    return {
        left: now.L - start.L,
        right: now.R - start.R,
        top: (now.T - start.T) * vertical,
        bottom: (now.B - start.B) * vertical,
    };
}

// Each moved edge goes through MoveEdge on the part as stored, then the result is written once.
async function commitEdges(partId, part, current, deltas)
{
    const context = {
        current,
        card: config.card,
    };
    const moved = config.edges
        .filter((edge) => Math.abs(deltas[edge]) > config.epsilon)
        .reduce((next, edge) => MoveEdge(next, edge, deltas[edge], context), {
            frame: part.frame,
            pin: part.pin,
        });
    await WritePartFrame(partId, {
        frame: moved.frame,
        pin: moved.pin,
    });
}

function rectToCqw(rect, face)
{
    const scale = config.cqwPerFace / face.width;
    return {
        L: (rect.left - face.left) * scale,
        T: (rect.top - face.top) * scale,
        R: (rect.right - face.left) * scale,
        B: (rect.bottom - face.top) * scale,
    };
}

/** Writes a box part's moved or resized rectangle once: each moved edge through the frame API. */
export async function CommitBoxRect(entry, face, startRect, endRect)
{
    const faceRect = face.getBoundingClientRect();
    const part = ResolvePartFrame(face, entry.partId);
    const current = {
        x: (startRect.left - faceRect.left) / faceRect.width * config.cqwPerFace,
        y: (startRect.top - faceRect.top) / faceRect.height * config.cqwPerFace,
        w: startRect.width / faceRect.width * config.cqwPerFace,
        h: startRect.height / faceRect.height * config.cqwPerFace,
    };
    const deltas = edgeDeltas(rectToCqw(startRect, faceRect), rectToCqw(endRect, faceRect), faceRect);
    await commitEdges(entry.partId, part, current, deltas);
}

/** The driver for the text box part. */
export const BoxDriver = {
    Hosted: true,
    Corners: true,
    Edges: true,
    Handles: (entry) => Boolean(config.parts[entry.partId]),
    // The frame follows the layer the fit moves, not the text drawn inside it.
    HandleElement: (element, entry) =>
        element.closest(config.parts[entry.partId].layerSelector) ?? element,
};

/** Clears the text box's frame and pins so it returns to its card layout; true when done. */
export async function ResetBox(entry)
{
    if (!config.parts[entry.partId])
    {
        return false;
    }
    await WritePartFrame(entry.partId, {
        frame: {},
        pin: {},
    });
    return true;
}
