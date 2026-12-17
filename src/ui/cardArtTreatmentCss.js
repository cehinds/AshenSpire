const amountFilters = new Set([
    'brightness',
    'contrast',
    'grayscale',
    'invert',
    'opacity',
    'saturate',
    'sepia',
]);
const numericToken = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(%|deg|px)?$/;
const filterToken = /[a-z-]+\((?:[^()]|\([^()]*\))*\)/gi;
const shadowToken = /(?:rgb|hsl)a?\([^()]*\)|[^\s]+/gi;
const hexColor = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const functionalColor = /^(?:rgb|hsl)a?\([\d\s.,+%/-]+\)$/i;
const namedColors = new Set([
    'black',
    'blue',
    'cyan',
    'gold',
    'gray',
    'green',
    'magenta',
    'orange',
    'purple',
    'red',
    'silver',
    'transparent',
    'white',
    'yellow',
]);
const maxFilterLength = 512;
const maxToneMultiplier = 20;
const maxShadowOffset = 64;
const maxBlur = 32;

export const StatusTreatmentBlendModes = Object.freeze([
    'normal',
    'screen',
    'lighten',
    'multiply',
    'overlay',
    'soft-light',
    'hard-light',
    'color-dodge',
    'color-burn',
    'difference',
    'exclusion',
    'darken',
    'hue',
    'saturation',
    'color',
    'luminosity',
]);

function validLength(token, low, high)
{
    const match = numericToken.exec(token);
    if (!match)
    {
        return false;
    }
    const number = Number(match[1]);
    return (match[2] === 'px' || (!match[2] && number === 0)) && number >= low && number <= high;
}

function validShadow(value)
{
    const parts = value.match(shadowToken) ?? [];
    const lengths = parts.filter((token) => !hexColor.test(token)
        && !functionalColor.test(token) && !namedColors.has(token.toLowerCase()));
    const offsets = lengths.slice(0, 2);
    return parts.length - lengths.length <= 1
        && lengths.length >= 2
        && lengths.length <= 3
        && offsets.every((token) => validLength(token, -maxShadowOffset, maxShadowOffset))
        && (lengths.length === 2 || validLength(lengths[2], 0, maxBlur));
}

function validFilter(token)
{
    const opening = token.indexOf('(');
    const name = token.slice(0, opening);
    const args = token.slice(opening + 1, -1).trim();
    if (name === 'drop-shadow')
    {
        return validShadow(args);
    }
    if (name === 'blur')
    {
        return validLength(args, 0, maxBlur);
    }
    const match = numericToken.exec(args);
    if (!match)
    {
        return false;
    }
    const number = Number(match[1]);
    if (name === 'hue-rotate')
    {
        return (match[2] === 'deg' || (!match[2] && number === 0)) && Math.abs(number) <= 360;
    }
    const isRatio = !match[2] || match[2] === '%';
    const amount = match[2] === '%' ? number / 100 : number;
    return amountFilters.has(name) && isRatio && amount >= 0 && amount <= maxToneMultiplier;
}

export function StatusTreatmentFilter(value)
{
    if (typeof value !== 'string' || !value.trim() || value.length > maxFilterLength)
    {
        return '';
    }
    const tokens = value.trim().match(filterToken) ?? [];
    const complete = tokens.join('').replace(/\s/g, '') === value.replace(/\s/g, '');
    return complete && tokens.every(validFilter) ? tokens.join(' ') : '';
}
