// The hand-handle driver for the text box (the rules layer): moving shifts the box, dragging a
// corner or edge resizes it. With a fit-to layer the inset on each side is written; without one,
// x, y, w and h are (card units). Both live in the text box's layer fit setting.
import { SetFieldValue } from '../../contentEditor/fieldPaths.js';
import { SnapToGrid } from '../../engineAdapter.js';
import { OpenFileRoot } from './contentRoot.js';
import config from './boxDriver.json' with { type: 'json' };

const { sides, rectKeys, edgeKeys } = config;

function rounded(value)
{
    return Math.round(value * config.decimals) / config.decimals;
}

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

function insetStart(fit)
{
    const inset = fit[config.insetKey] ?? {};
    const shared = Number(inset[config.allKey]) || 0;
    return Object.fromEntries(Object.values(sides).map((side) =>
    {
        const own = inset[side];
        const hasOwn = own !== undefined && own !== null && own !== '';
        return [side, hasOwn ? Number(own) : shared];
    }));
}

function pathOf(box, ...parts)
{
    return [box.path, ...parts].join(config.pathJoin);
}

function writeInsets(root, box, start, rect, now)
{
    const next = {
        [sides.left]: start.inset.left + (now.L - rect.L),
        [sides.top]: start.inset.top + (now.T - rect.T),
        [sides.right]: start.inset.right - (now.R - rect.R),
        [sides.bottom]: start.inset.bottom - (now.B - rect.B),
    };
    Object.entries(next).forEach(([side, value]) =>
    {
        SetFieldValue(root, pathOf(box, config.insetKey, side), rounded(value));
    });
}

function writeRect(root, box, now)
{
    const units = config.unitsPerCqw;
    const next = {
        [rectKeys.x]: now.L * units,
        [rectKeys.y]: now.T * units,
        [rectKeys.w]: (now.R - now.L) * units,
        [rectKeys.h]: (now.B - now.T) * units,
    };
    Object.entries(next).forEach(([key, value]) =>
    {
        SetFieldValue(root, pathOf(box, key), rounded(value));
    });
}

function snapped(value, options)
{
    return SnapToGrid(value, [], options?.snapOff);
}

function movedRect(rect, delta, options)
{
    const dx = snapped(rect.L + delta.x, options) - rect.L;
    const dy = snapped(rect.T + delta.y, options) - rect.T;
    return {
        L: rect.L + dx,
        T: rect.T + dy,
        R: rect.R + dx,
        B: rect.B + dy,
    };
}

// A resize that would leave the box too small on an axis is ignored on that axis.
function keepsMinimum(rect, now)
{
    const kept = { ...now };
    if (now.R - now.L < config.minBoxCqw)
    {
        Object.assign(kept, { L: rect.L, R: rect.R });
    }
    if (now.B - now.T < config.minBoxCqw)
    {
        Object.assign(kept, { T: rect.T, B: rect.B });
    }
    return kept;
}

function resizedRect(rect, handle, delta, options)
{
    const now = { ...rect };
    config.edges[handle].forEach((edge) =>
    {
        const key = edgeKeys[edge];
        const shift = config.horizontalEdges.includes(edge)
            ? delta.x
            : delta.y;
        now[key] = snapped(rect[key] + shift, options);
    });
    return keepsMinimum(rect, now);
}

/** The driver for the text box part. */
export const BoxDriver = {
    Corners: true,
    Edges: true,
    Handles: (entry) => Boolean(config.parts[entry.partId]),
    async Begin(entry, element)
    {
        const box = config.parts[entry.partId];
        const file = await OpenFileRoot(box.file, '', box.section);
        const layer = element.closest(box.layerSelector) ?? element;
        const rect = cqwRect(layer);
        const fit = file.root()?.rules?.textBox?.layerFit?.layers?.rules ?? {};
        const start = { inset: insetStart(fit) };
        const write = (now) =>
        {
            const root = file.root();
            if (fit[config.fitToKey])
            {
                writeInsets(root, box, start, rect, now);
            }
            else
            {
                writeRect(root, box, now);
            }
            file.changed();
        };
        return {
            Move: (delta, options) => write(movedRect(rect, delta, options)),
            Resize: (handle, delta, options) => write(resizedRect(rect, handle, delta, options)),
            Scale: (factor, options) =>
            {
                const delta = {
                    x: (rect.R - rect.L) * (factor - 1),
                    y: (rect.B - rect.T) * (factor - 1),
                };
                write(resizedRect(rect, config.scaleHandle, delta, options));
            },
        };
    },
};
