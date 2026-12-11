// The card rail's sigil marks: a tag whose right-edge mark names a Sigils list entry draws that
// sigil's shape, in its colour token, filled or as an outline.
import { ACTION_SIGILS } from '../../content/combatSigils.js';
import {
    MarkBoxDeclarations,
    MarkBoxKeys,
    ResolveMarkBox,
} from '../../model/markBoxEdit.js';
import { RailMarkKind } from '../../model/railMarks.js';
import { FillTemplate } from '../../model/textTemplate.js';
import { TokenColorValue } from './tokenStyle.js';
import settings from './railSigilMark.json' with { type: 'json' };

/** The Sigils list entry a rail tag's right-edge mark names, or null. */
export function RailSigilOf(tag)
{
    return tag.railMark?.kind === RailMarkKind.sigil
        ? ACTION_SIGILS[tag.railMark.sigil]
        : null;
}

/** The rail icon id of a tag's sigil mark, or null when its mark is not a sigil. */
export function RailSigilIconId(tag)
{
    return RailSigilOf(tag)
        ? settings.iconPrefix + tag.railMark.sigil
        : null;
}

/** What a rail row takes from its tag's sigil: the colour value and whether it is an outline. */
export function RailSigilLook(tag)
{
    const sigil = RailSigilOf(tag);
    return {
        color: TokenColorValue(sigil?.color),
        outlined: sigil
            ? !sigil.solid
            : false,
    };
}

function paintOf(outlined)
{
    return outlined
        ? FillTemplate(settings.outlinePaint, { width: settings.outlineWidth })
        : settings.solidPaint;
}

/** The svg attributes of a rail mark: its view box, fill rule, paint and fit. */
export function RailSvgAttributes(outlined, fit)
{
    return FillTemplate(
        settings.svgAttributes,
        {
            viewBox: settings.viewBox,
            paint: paintOf(outlined),
            fit,
        },
    );
}

/** The flex alignment word a rail mark box's align setting writes. */
export function RailAlignment(align)
{
    return settings.alignments[align] ?? align;
}

/** The style attribute that gives one rail mark its own size and offset, or none when it has none. */
export function RailMarkStyleAttribute(tagId, config)
{
    const override = config.markBox?.[MarkBoxKeys.overrides]?.[tagId];
    if (!override)
    {
        return '';
    }
    const group = {
        [MarkBoxKeys.size]: config.sizeCqw,
        [MarkBoxKeys.offsetX]: settings.noOffset,
        [MarkBoxKeys.offsetY]: settings.noOffset,
    };
    const box = ResolveMarkBox(group, override);
    const declarations = MarkBoxDeclarations(box, settings.sizeVariable, settings.unit);
    return FillTemplate(
        settings.styleAttribute,
        { declarations: declarations.join(settings.separator) },
    );
}
