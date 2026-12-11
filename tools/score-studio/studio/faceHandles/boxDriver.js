// The hand-handle driver for the text box (the rules layer). A drag only moves the layer on
// screen; on release each moved edge is written once through the part frame API, so a pinned
// edge changes its offset and an unpinned one changes the frame, by exactly the pointer's delta.
import {
    MoveEdge,
    RectAfterMove,
    RectAfterResize,
    RectAfterScale,
    RectAfterShift,
} from '../../engineAdapter.js';
import { ResolvePartFrame, WritePartFrame } from '../partFrameApi.js';
import config from './boxDriver.json' with { type: 'json' };

function cqwRect(element)
{
    const face = element.closest(config.faceSelector).getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    const scale = config.cqwPerFace / face.width;
    return {
        L: (rect.left - face.left) * scale,
        T: (rect.top - face.top) * scale,
        R: (rect.right - face.left) * scale,
        B: (rect.bottom - face.top) * scale,
    };
}

// While the fit is frozen the face is not redrawn, so the layer is moved directly. Its box is
// written as percent of the layer's own positioning parent, from where the face holds it now.
function placeLayer(layer, now)
{
    const face = layer.closest(config.faceSelector)?.getBoundingClientRect();
    const parent = (layer.offsetParent ?? layer.parentElement)?.getBoundingClientRect();
    if (!face || !parent || !parent.width || !parent.height)
    {
        return;
    }
    const perCqw = face.width / config.cqwPerFace;
    const left = face.left + now.L * perCqw;
    const top = face.top + now.T * perCqw;
    const percent = (value, size) => `${(value / size) * config.cqwPerFace}${config.percent}`;
    Object.assign(layer.style, {
        left: percent(left - parent.left, parent.width),
        top: percent(top - parent.top, parent.height),
        width: percent((now.R - now.L) * perCqw, parent.width),
        height: percent((now.B - now.T) * perCqw, parent.height),
    });
}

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

function percentRect(layer, face)
{
    const rect = layer.getBoundingClientRect();
    return {
        x: (rect.left - face.left) / face.width * config.cqwPerFace,
        y: (rect.top - face.top) / face.height * config.cqwPerFace,
        w: rect.width / face.width * config.cqwPerFace,
        h: rect.height / face.height * config.cqwPerFace,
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

/** The layer element a box part's outline and handles surround. */
export function BoxLayerOf(element, entry)
{
    return element.closest(config.parts[entry.partId].layerSelector) ?? element;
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
    FreezesFit: true,
    Handles: (entry) => Boolean(config.parts[entry.partId]),
    // The frame follows the layer the fit moves, not the text drawn inside it.
    HandleElement: (element, entry) =>
        element.closest(config.parts[entry.partId].layerSelector) ?? element,
    async Begin(entry, element)
    {
        const box = config.parts[entry.partId];
        const layer = element.closest(box.layerSelector) ?? element;
        const face = layer.closest(config.faceSelector).getBoundingClientRect();
        const rect = cqwRect(layer);
        const part = ResolvePartFrame(layer.closest(config.faceSelector), entry.partId);
        const current = percentRect(layer, face);
        const styled = layer.getAttribute(config.styleAttribute);
        let last = null;
        const write = (now) =>
        {
            placeLayer(layer, now);
            last = now;
        };
        return {
            Flush: () => (last
                ? commitEdges(entry.partId, part, current, edgeDeltas(rect, last, face))
                : Promise.resolve()),
            Discard: () =>
            {
                last = null;
                layer.setAttribute(config.styleAttribute, styled ?? config.blank);
            },
            Move: (delta, options) => write(RectAfterMove(rect, delta, options?.snapOff)),
            Resize: (handle, delta, options) =>
            {
                write(RectAfterResize(rect, handle, delta, options?.snapOff));
            },
            Scale: (factor, options, shift) =>
            {
                const scaled = RectAfterScale(rect, factor, options?.snapOff);
                write(shift ? RectAfterShift(scaled, shift) : scaled);
            },
        };
    },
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
