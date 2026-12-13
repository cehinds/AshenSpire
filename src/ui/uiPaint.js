import graphics from '../content/uiColors.json' with { type: 'json' };
import sheets from '../content/styleColors.json' with { type: 'json' };
import { ValidPaint } from '../../engine/runtime/validPaint.js';

// Some of these colors flow into SVG markup. Only publish numeric colors.
function checked(source)
{
    for (const table of Object.values(source))
    {
        for (const [name, value] of Object.entries(table))
        {
            if (!ValidPaint(value))
            {
                throw new TypeError(name);
            }
        }
    }
    return source;
}

export const UiPaint = checked(graphics);

/** Apply to a supplied style declaration so isolated previews can use a separate palette. */
export function InstallStylePalette(style, palette = sheets)
{
    for (const table of Object.values(checked(palette)))
    {
        for (const [property, color] of Object.entries(table))
        {
            if (/^--paint-[\w-]+$/.test(property))
            {
                style.setProperty(property, color);
            }
        }
    }
}

// Tagged templates keep inserted text untouched. Only authored literal segments
// can reference a swatch, even if a player's name contains the same marker.
export function PaintText(table)
{
    return (segments, ...values) =>
    {
        let result = '';
        for (const [index, segment] of segments.entries())
        {
            const colored = segment.replace(/@paint\((\w+)\)/g, (marker, key) =>
            {
                if (!Object.hasOwn(table, key))
                {
                    throw new TypeError(key);
                }
                return table[key];
            });
            result += colored;
            if (index < values.length)
            {
                result += String(values[index]);
            }
        }
        return result;
    };
}
