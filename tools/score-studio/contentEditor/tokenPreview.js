// A live preview of a template with its {tokens} filled from sample values.
// Any Studio text with tokens can use it: uiStrings rows now, feature wording later.
import { El } from './dom.js';
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { DomTag } from '../studio/kit/dom.js';

const GLOBAL_FLAG = 'g';

function tokenPattern(pattern)
{
    return new RegExp(pattern, GLOBAL_FLAG);
}

function hasSample(samples, token)
{
    return Object.hasOwn(samples, token);
}

// The distinct token names in `text`, in the order they first appear.
export function TemplateTokens(text, pattern)
{
    const matches = [...String(text ?? '').matchAll(tokenPattern(pattern))];
    const names = matches.map((match) => match[1]);
    return [...new Set(names)];
}

// The text cut into plain runs and tokens: each { text } or { token, text, sampled }.
export function PreviewParts(
    text,
    samples,
    pattern,
)
{
    const source = String(text ?? '');
    const parts = [];
    let cursor = 0;
    for (const match of source.matchAll(tokenPattern(pattern)))
    {
        parts.push({ text: source.slice(cursor, match.index) });
        const token = match[1];
        const sampled = hasSample(samples, token);
        parts.push({
            token,
            sampled,
            text: sampled
                ? String(samples[token])
                : match[0],
        });
        cursor = match.index + match[0].length;
    }
    parts.push({ text: source.slice(cursor) });
    return parts.filter((part) => part.token || part.text);
}

// One span per part; a token is marked, and one with no sample says so on hover.
// `options`: { samples, pattern, classes: { preview, token, unsampled }, noSampleText }.
export function RenderTokenPreview(text, options)
{
    const {
        samples,
        pattern,
        classes,
        noSampleText,
    } = options;
    const children = PreviewParts(
        text,
        samples,
        pattern,
    ).map((part) =>
    {
        if (!part.token)
        {
            return document.createTextNode(part.text);
        }
        const className = part.sampled
            ? classes.token
            : `${classes.token} ${classes.unsampled}`;
        const title = part.sampled
            ? part.token
            : FillTemplate(noSampleText, { token: part.token });
        return El(DomTag.Span, {
            className,
            title,
            text: part.text,
        });
    });
    return El(
        DomTag.Span,
        { className: classes.preview },
        children,
    );
}
