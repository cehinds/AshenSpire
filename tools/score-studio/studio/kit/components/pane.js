// tools/score-studio/studio/kit/components/pane.js — standalone layout & container partials
// (PaneHead, Pane, StudioShell, SplitLayout, Div, Span, Strong, List, Iframe).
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
    tokens: TOKENS,
} = compConfig;

/** Standalone pane header partial backed by `_PaneHead.html`. */
export function PaneHeadHtml({
    heading = TOKENS.empty,
    headingHtml = null,
    actions = TOKENS.empty,
    className = null,
    style = null,
    id = null,
    data = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className: ClassNames(CLS.paneHead, className),
        style,
        data,
    });
    return RenderPartial(PARTIALS.paneHead, {
        attrs,
        heading: headingHtml !== null && headingHtml !== undefined
            ? headingHtml
            : EscapeHtml(heading),
        actions: JoinHtml(actions),
    });
}

/** Standalone `<br>` break partial backed by `_Break.html`. */
export function BreakHtml()
{
    return RenderPartial(PARTIALS.break);
}

/** Standalone pane section partial backed by `_Pane.html`. */
export function PaneHtml({
    id = null,
    content = TOKENS.empty,
    className = null,
    style = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className: ClassNames(CLS.pane, className),
        style,
    });
    return RenderPartial(PARTIALS.pane, {
        attrs,
        content: JoinHtml(content),
    });
}

/** Standalone split-column layout partial backed by `_SplitLayout.html`. */
export function SplitLayoutHtml({
    panes = [],
    className = CLS.grid2,
    style = null,
    id = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className,
        style,
    });
    return RenderPartial(PARTIALS.splitLayout, {
        attrs,
        panes: JoinHtml(panes),
    });
}

/** Standalone Studio shell partial (top toolbar + body) backed by `_StudioShell.html`. */
export function StudioShellHtml({
    toolbar = [],
    body = TOKENS.empty,
} = {})
{
    return RenderPartial(PARTIALS.studioShell, {
        shellClass: CLS.shell,
        toolbarClass: CLS.toolbar,
        toolbar: JoinHtml(toolbar),
        body: JoinHtml(body),
    });
}

/** Standalone generic container partial backed by `_Div.html`. */
export function DivHtml({
    id = null,
    className = null,
    style = null,
    title = null,
    data = null,
    content = TOKENS.empty,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className,
        style,
        title,
        data,
    });
    return RenderPartial(PARTIALS.div, {
        attrs,
        content: JoinHtml(content),
    });
}

/** Standalone generic inline span partial backed by `_Span.html`. */
export function SpanHtml({
    id = null,
    className = null,
    style = null,
    title = null,
    data = null,
    content = TOKENS.empty,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className,
        style,
        title,
        data,
    });
    return RenderPartial(PARTIALS.span, {
        attrs,
        content: JoinHtml(content),
    });
}

/** Standalone `<strong>` partial backed by `_Strong.html`. */
export function StrongHtml({
    text = TOKENS.empty,
    className = null,
    style = null,
} = {})
{
    const attrs = CommonAttrsHtml({ className, style });
    return RenderPartial(PARTIALS.strong, { attrs, text });
}

/** Standalone collapsible section partial backed by `_Details.html`. */
export function DetailsHtml({
    summary = TOKENS.empty,
    content = TOKENS.empty,
    className = null,
    data = null,
    open = false,
} = {})
{
    return RenderPartial(PARTIALS.details, {
        attrs: CommonAttrsHtml({ className, data }),
        open: BoolAttrHtml(ATTRS.open, open),
        summary: JoinHtml(summary),
        content: JoinHtml(content),
    });
}

/** Standalone `<li>` partial backed by `_ListRow.html`. */
export function ListRowHtml({
    content = TOKENS.empty,
    className = null,
    style = null,
    data = null,
} = {})
{
    const attrs = CommonAttrsHtml({ className, style, data });
    return RenderPartial(PARTIALS.listRow, {
        attrs,
        content: JoinHtml(content),
    });
}

/** Standalone `<ul>` partial backed by `_UnorderedList.html`. */
export function ListHtml({
    items = [],
    className = null,
    style = null,
    id = null,
} = {})
{
    const attrs = CommonAttrsHtml({ id, className, style });
    return RenderPartial(PARTIALS.unorderedList, {
        attrs,
        items: JoinHtml(items),
    });
}

/** Standalone `<code>` inline partial backed by `_CodeInline.html`. */
export function CodeInlineHtml(text = TOKENS.empty)
{
    return RenderPartial(PARTIALS.codeInline, { text });
}

/** Standalone `<iframe>` partial backed by `_Iframe.html`. */
export function IframeHtml({
    id = null,
    src = TOKENS.empty,
    title = null,
    className = null,
    style = null,
} = {})
{
    const attrs = JoinHtml([
        CommonAttrsHtml({
            id,
            className,
            title,
            style,
        }),
        AttrHtml(ATTRS.src, src),
    ]);
    return RenderPartial(PARTIALS.iframe, { attrs });
}
