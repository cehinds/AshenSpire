// Rounds a Moveable move to the toolbar grid, measured from the card's top left.
import { SnapSettings } from '../../engineAdapter.js';
import config from './gridSnap.json' with { type: 'json' };

function roundedTo(value, step)
{
    return Math.round(value / step) * step;
}

function gridPx(face)
{
    const settings = SnapSettings();
    return settings[config.gridKey] * face.getBoundingClientRect().width / config.cqwPerFace;
}

/**
 * The move, in pixels, with the part's top left on the grid when Snap is on.
 * @param {{element: Element}} item The held part.
 * @param {number[]} translate Moveable's [x, y] move from the start.
 */
export function GridDelta(item, translate)
{
    const settings = SnapSettings();
    const face = item?.element.closest(config.faceSelector);
    const step = face && gridPx(face);
    if (!settings[config.enabledKey] || !step)
    {
        return translate;
    }
    const origin = face.getBoundingClientRect();
    const start = item.start ?? item.element.getBoundingClientRect();
    return [
        roundedTo(start.left - origin.left + translate[0], step) - (start.left - origin.left),
        roundedTo(start.top - origin.top + translate[1], step) - (start.top - origin.top),
    ];
}
