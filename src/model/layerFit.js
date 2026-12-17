// Where a face layer sits when it is set against another layer or by its own numbers.
// Both work on plain rectangles { x, y, w, h }; blank values mean "not set".
const NOTHING = '';
const NONE = 0;

function isSet(value)
{
    const blank = value === NOTHING || value === null || value === undefined;

    return !blank && Number.isFinite(Number(value));
}

/**
 * A rectangle pulled in from each side of a source rectangle.
 * @param {object} source The rectangle to fill: { x, y, w, h }.
 * @param {object} sides The inset on each side: { top, right, bottom, left }.
 * @param {number} scale How many rectangle units one inset unit is.
 * @returns {object|null} The inset rectangle, or null when nothing is left of the source.
 */
export function InsetRect(source, sides, scale)
{
    const top = Number(sides.top) * scale;
    const right = Number(sides.right) * scale;
    const bottom = Number(sides.bottom) * scale;
    const left = Number(sides.left) * scale;
    const width = source.w - left - right;
    const height = source.h - top - bottom;
    if (width <= NONE || height <= NONE)
    {
        return null;
    }

    return {
        x: source.x + left,
        y: source.y + top,
        w: width,
        h: height,
    };
}

/**
 * A layer's own rectangle with the values the fit sets laid over it.
 * @param {object} layer The layer, holding x, y, w and h.
 * @param {object} fit The fit, holding the values to set; blanks keep the layer's.
 * @param {string[]} rectKeys The names of the rectangle values.
 * @returns {object} The rectangle values to lay over the layer.
 */
export function ExplicitRect(layer, fit, rectKeys)
{
    return Object.fromEntries(rectKeys.map((key) =>
    {
        return [key, isSet(fit[key]) ? Number(fit[key]) : layer[key]];
    }));
}
