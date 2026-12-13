import limits from './validPaint.json' with { type: 'json' };

// Allow only numeric, non-executable colors in authored SVG and CSS.
function component(value, maximum)
{
    if (!/^\d*\.?\d+%?$/.test(value))
    {
        return false;
    }
    const limit = /%$/.test(value)
        ? limits.percent
        : maximum;
    return Number.parseFloat(value) <= limit;
}

function validChannels(content)
{
    const legacy = /,/.test(content);
    const [
        channels,
        opacity,
        extra,
    ] = content.split(/\s*\/\s*/);
    if (extra !== undefined || (legacy && opacity !== undefined))
    {
        return false;
    }
    const [
        red,
        green,
        blue,
        alpha,
        overflow,
    ] = channels.split(
        legacy
            ? /\s*,\s*/
            : /\s+/,
    );
    const transparency = alpha ?? opacity;
    return [
        red,
        green,
        blue,
    ].every(item => component(item, limits.channel))
        && (transparency === undefined || component(transparency, 1))
        && overflow === undefined
        && (legacy || alpha === undefined);
}

/**
 * Checks an authored SVG or CSS color against the supported numeric formats.
 * @param {unknown} value The proposed paint value.
 * @returns {boolean} Whether it is a valid hex, RGB or RGBA color.
 */
export function ValidPaint(value)
{
    if (typeof value !== typeof '')
    {
        return false;
    }
    if (/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(value))
    {
        return true;
    }
    const content = /^rgba?\(([^()]*)\)$/i.exec(value)?.[1]?.trim();
    if (!content || !/^[\d,.%\s/]+$/.test(content))
    {
        return false;
    }
    return validChannels(content);
}
