// Draws a design token name (camelCase, as tokens.json writes it) as CSS: a colour style on a
// mark, and the tint attribute and variable on a card face.
import { FillTemplate } from '../../model/textTemplate.js';
import { esc } from './tooltip.js';
import settings from './tokenStyle.json' with { type: 'json' };

const UPPER_CASE = new RegExp(settings.upperCase, settings.upperFlags);

function variableOf(token)
{
    const kebab = token.replace(
        UPPER_CASE,
        letter => settings.separator + letter.toLowerCase(),
    );
    return FillTemplate(
        settings.variable,
        { name: esc(kebab) },
    );
}

/** The CSS colour value a design token names, or nothing without one. */
export function TokenColorValue(token)
{
    return token
        ? variableOf(token)
        : '';
}

/** The style attribute that colours a mark with a token, or nothing without one. */
export function TokenColorStyle(token)
{
    return token
        ? FillTemplate(settings.colorStyle, { variable: variableOf(token) })
        : '';
}

/** The data attribute a card face carries for its Card Type's tint, or nothing without one. */
export function FaceTintAttribute(tint)
{
    return tint
        ? FillTemplate(settings.tintAttribute, { tint: esc(tint) })
        : '';
}

/** The style text that sets the face tint variable, or nothing without a tint. */
export function FaceTintStyle(tint)
{
    return tint
        ? FillTemplate(settings.tintStyle, { variable: variableOf(tint) })
        : '';
}
