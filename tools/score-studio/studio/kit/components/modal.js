// tools/score-studio/studio/kit/components/modal.js — standalone ModalShell and CodeBlock
// components backed by standalone `.html` partials.
import compConfig from './components.json' with { type: 'json' };
import { PARTIALS, RenderPartial } from '../partialView.js';
import {
    CommonAttrsHtml,
    JoinHtml,
} from './attrUtils.js';

const {
    classes: CLS,
    tokens: TOKENS,
} = compConfig;

/** Standalone modal dialog layout backed by `_ModalShell.html`. */
export function ModalShellHtml({
    title = TOKENS.empty,
    headActions = [],
    body = [],
    footer = [],
} = {})
{
    return RenderPartial(PARTIALS.modalShell, {
        cardClass: CLS.modalCard,
        headClass: CLS.modalHead,
        bodyClass: CLS.modalBody,
        footClass: CLS.modalFoot,
        title,
        headActions: JoinHtml(headActions),
        body: JoinHtml(body),
        footer: JoinHtml(footer),
    });
}

/** Standalone `<pre>` code/output block backed by `_CodeBlock.html`. */
export function CodeBlockHtml({
    content = TOKENS.empty,
    className = null,
    style = null,
    id = null,
} = {})
{
    const attrs = CommonAttrsHtml({ id, className, style });
    return RenderPartial(PARTIALS.codeBlock, { attrs, content });
}
