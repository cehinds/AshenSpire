// The footer's mark box: one size, gap and alignment for every mark in the band, from the footer
// settings of the Sigils list, written as the CSS variables the stylesheet reads.
import {
    FooterBoxFor,
    FooterFit,
} from '../../model/footerMarks.js';
import { FillTemplate } from '../../model/textTemplate.js';
import { esc } from './tooltip.js';
import settings from './footerMarkBox.json' with { type: 'json' };

function declaration(name, value)
{
    return FillTemplate(
        settings.declaration,
        {
            name,
            value,
        },
    );
}

/** The CSS declarations that size and align a footer holding this many marks. */
export function FooterBoxDeclarations(markCount)
{
    const box = FooterBoxFor(markCount);
    const { variables, units } = settings;
    return [
        declaration(variables.size, box.sizeCqw + units.cqw),
        declaration(variables.gap, box.gapCqw + units.cqw),
        declaration(variables.label, box.labelCqw + units.cqw),
        declaration(variables.spacing, box.letterSpacingEm + units.em),
        declaration(variables.align, settings.alignments[box.align] ?? box.align),
    ];
}

/** The attribute that fits a mark's shape into the footer's box. */
export function FooterFitAttribute()
{
    return FillTemplate(
        settings.fitAttribute,
        { fit: esc(FooterFit()) },
    );
}

/** The declarations joined, ready for a style attribute. */
export function FooterBoxStyle(markCount)
{
    return FooterBoxDeclarations(markCount).join(settings.separator) + settings.separator;
}

/** Gives every footer mark the action icon's look from the card layout, not just the first. */
export function PaintFooterMarks(face, doc, paint)
{
    const look = doc.components?.[settings.paint.component];
    if (!look)
    {
        return;
    }
    face.querySelectorAll(settings.paint.markSelector).forEach((node) => paint(node, look));
}

/** True for a rail mark drawn from the Sigils list: the layout's stock symbols never replace it. */
export function SigilDrawn(node)
{
    const iconId = node.dataset?.[settings.paint.iconIdKey] ?? settings.blank;
    return settings.paint.sigilPrefixes.some((prefix) => iconId.startsWith(prefix));
}

/** A mark's own declarations joined into the style attribute it has, or one made for them. */
export function WithDeclarations(styleAttribute, declarations)
{
    const joined = declarations.join(settings.separator);
    if (!styleAttribute)
    {
        return FillTemplate(settings.styleAttribute, { declarations: joined });
    }
    return styleAttribute.replace(
        new RegExp(settings.closingQuote),
        settings.separator + joined + settings.quote,
    );
}
