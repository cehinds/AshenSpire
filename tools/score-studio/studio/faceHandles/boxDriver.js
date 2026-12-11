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
import { MoveRect, ResizeRect } from '../gestureGeometry.js';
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

function vertical(face)
{
    return face.width / face.height;
}

// The cqw rect as { x, y, w, h } in percent of the card face, the helpers' unit.
function toPercent(rect, face)
{
    return {
        x: rect.L,
        y: rect.T * vertical(face),
        w: rect.R - rect.L,
        h: (rect.B - rect.T) * vertical(face),
    };
}

// A helper's percent rect back as the cqw rect the layer is placed from.
function clamped(next, face)
{
    return {
        L: next.x,
        T: next.y / vertical(face),
        R: next.x + next.w,
        B: (next.y + next.h) / vertical(face),
    };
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

/** The driver for the text box part. */
export const BoxDriver = {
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
            Move: (delta, options) =>
            {
                const snapped = RectAfterMove(rect, delta, options?.snapOff);
                write(clamped(MoveRect(
                    toPercent(rect, face),
                    snapped.L - rect.L,
                    (snapped.T - rect.T) * vertical(face),
                    config.bounds,
                ), face));
            },
            Resize: (handle, delta, options) =>
            {
                const snapped = RectAfterResize(rect, handle, delta, options?.snapOff);
                write(clamped(ResizeRect(
                    toPercent(rect, face),
                    handle,
                    (handle.includes(config.east) ? snapped.R - rect.R : snapped.L - rect.L),
                    (handle.includes(config.south) ? snapped.B - rect.B : snapped.T - rect.T) * vertical(face),
                    {
                        ...config.resizeLimits,
                        bounds: config.bounds,
                        keepAspect: options?.keepAspect,
                        fromCentre: options?.fromCentre,
                    },
                ), face));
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
