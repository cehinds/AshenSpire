// The hand-handle driver for the text box (the rules layer): moving shifts the box, dragging a
// corner or edge resizes it. With a fit-to layer the inset on each side is written; without one,
// x, y, w and h are (card units). Both live in the text box's layer fit setting.
import { SetFieldValue } from '../../contentEditor/fieldPaths.js';
import {
    FitWrites,
    InsetStart,
    RectAfterMove,
    RectAfterResize,
    RectAfterScale,
    RectAfterShift,
} from '../../engineAdapter.js';
import { OpenFileRoot } from './contentRoot.js';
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

/** The driver for the text box part. */
export const BoxDriver = {
    Corners: true,
    Edges: true,
    Handles: (entry) => Boolean(config.parts[entry.partId]),
    // The frame follows the layer the fit moves, not the text drawn inside it.
    HandleElement: (element, entry) =>
        element.closest(config.parts[entry.partId].layerSelector) ?? element,
    async Begin(entry, element)
    {
        const box = config.parts[entry.partId];
        // Measured before the await: opening the file can redraw and detach the element.
        const rect = cqwRect(element.closest(box.layerSelector) ?? element);
        const file = await OpenFileRoot(box.file, config.rootPath, box.section);
        const fit = file.root()?.rules?.textBox?.layerFit?.layers?.rules ?? {};
        const insets = InsetStart(fit);
        const write = (now) =>
        {
            FitWrites(fit, insets, rect, now).forEach(([path, value]) =>
            {
                SetFieldValue(file.root(), [box.path, path].join(config.pathJoin), value);
            });
            file.changed();
        };
        return {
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

/** Clears the text box's fit so it returns to its card layout rectangle; true when done. */
export async function ResetBox(entry)
{
    const box = config.parts[entry.partId];
    if (!box)
    {
        return false;
    }
    const file = await OpenFileRoot(box.file, config.rootPath, box.section);
    config.resetPaths.forEach((path) =>
    {
        SetFieldValue(file.root(), [box.path, path].join(config.pathJoin), config.blank);
    });
    file.changed();
    return true;
}
