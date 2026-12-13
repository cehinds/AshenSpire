import colors from '../../src/content/styleColors.json' with { type: 'json' };

const properties = new Set(Object.values(colors).flatMap(group => Object.keys(group)));

// Resolve only palette calls. Older checks still verify the original CSS fallback,
// even when Studio has intentionally changed the live theme.
export function PaletteFallback(css)
{
    return css.replace(
        /var\((--paint-[\w-]+),(#[a-f\d]{3,8}|rgba?\([\d.,/ %]+\))\)/ig,
        (source, key, fallback) => properties.has(key)
            ? fallback
            : source,
    );
}
