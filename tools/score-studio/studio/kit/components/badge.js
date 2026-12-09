// tools/score-studio/studio/kit/components/badge.js — standalone Badge, Pill, and MutedText
// components backed by standalone `.html` partials.
import { EscapeHtml } from '../../studioCore.js';
import compConfig from './components.json' with { type: 'json' };
import { PARTIALS, RenderPartial } from '../partialView.js';
import {
    ClassNames,
    CommonAttrsHtml,
} from './attrUtils.js';

const {
    classes: CLS,
    badgeTones: BADGE_TONES,
    pillTones: PILL_TONES,
    tokens: TOKENS,
    flags: FLAGS,
} = compConfig;

/** Standalone status badge component backed by `_Badge.html`. */
export function BadgeHtml({
    label = TOKENS.empty,
    html = null,
    tone = BADGE_TONES.default,
    className = null,
    title = null,
    style = null,
    id = null,
} = {})
{
    const toneClass = BADGE_TONES[tone] ?? tone;
    const attrs = CommonAttrsHtml({
        id,
        className: ClassNames(CLS.badge, toneClass, className),
        title,
        style,
    });
    const content = html !== null && html !== undefined
        ? html
        : EscapeHtml(label);
    return RenderPartial(PARTIALS.badge, { attrs, content });
}

/** Standalone rule-clause pill component backed by `_Pill.html`. */
export function PillHtml({
    label = TOKENS.empty,
    tone = PILL_TONES.when,
    className = null,
} = {})
{
    const toneClass = PILL_TONES[tone] ?? tone;
    const attrs = CommonAttrsHtml({
        className: ClassNames(CLS.pill, toneClass, className),
    });
    return RenderPartial(PARTIALS.pill, { attrs, label });
}

/** Standalone muted text component backed by `_MutedInline.html` / `_MutedParagraph.html`. */
export function MutedTextHtml({
    text = null,
    html = null,
    inline = FLAGS.no,
    className = null,
    style = null,
    id = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className: ClassNames(CLS.muted, className),
        style,
    });
    const content = html !== null && html !== undefined
        ? html
        : EscapeHtml(text ?? TOKENS.empty);
    const partial = inline
        ? PARTIALS.mutedInline
        : PARTIALS.mutedParagraph;
    return RenderPartial(partial, { attrs, content });
}
