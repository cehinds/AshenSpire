// tools/score-studio/studio/kit/components/button.js — standalone Button, ToolbarGroup, and
// SubtabStrip components backed by standalone `.html` partials.
import { EscapeHtml } from '../../studioCore.js';
import compConfig from './components.json' with { type: 'json' };
import { PARTIALS, RenderPartial } from '../partialView.js';
import {
    AttrHtml,
    BoolAttrHtml,
    ClassNames,
    CommonAttrsHtml,
    JoinHtml,
} from './attrUtils.js';

const {
    attrs: ATTRS,
    classes: CLS,
    buttonVariants: VARIANTS,
    inputTypes: TYPES,
    flags: FLAGS,
    tokens: TOKENS,
} = compConfig;

/** Standalone button component backed by `_Button.html`. */
export function ButtonHtml({
    id = null,
    label = null,
    html = null,
    variant = VARIANTS.default,
    className = null,
    title = null,
    disabled = FLAGS.no,
    style = null,
    data = null,
} = {})
{
    const fullClass = ClassNames(VARIANTS[variant] || variant || VARIANTS.default, className);
    const attrs = JoinHtml([
        CommonAttrsHtml({
            id,
            className: fullClass,
            title,
            style,
            data,
        }),
        AttrHtml(ATTRS.type, TYPES.button),
        BoolAttrHtml(ATTRS.disabled, disabled),
    ]);
    const content = html !== null && html !== undefined
        ? html
        : EscapeHtml(label ?? TOKENS.empty);
    return RenderPartial(PARTIALS.button, { attrs, content });
}

/** Standalone horizontal toolbar group backed by `_ToolbarGroup.html`. */
export function ToolbarGroupHtml({
    items = [],
    className = null,
    style = null,
    id = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className: ClassNames(CLS.toolbarGroup, className),
        style,
    });
    return RenderPartial(PARTIALS.toolbarGroup, {
        attrs,
        items: JoinHtml(items),
    });
}

/** Standalone subtab strip composed of `_Button.html` partials. */
export function SubtabStripHtml({
    items = [],
    activeTab = null,
    resolveLabel = item => item.label,
    wrapClass = null,
} = {})
{
    const buttons = items.map(item =>
    {
        const active = activeTab === item.tab
            ? CLS.subtabActive
            : null;
        return ButtonHtml({
            id: item.id,
            label: resolveLabel(item),
            variant: CLS.subtab,
            className: active,
            data: item.data || null,
        });
    });
    if (wrapClass)
    {
        return RenderPartial(PARTIALS.div, {
            attrs: AttrHtml(ATTRS.className, wrapClass),
            content: JoinHtml(buttons),
        });
    }
    return JoinHtml(buttons);
}
