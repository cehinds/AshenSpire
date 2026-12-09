// The workspace kit's element builder and text highlighter.
import kit from '../config/kit.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';

const NO_MATCH = -1;

/** A CSS length in pixels, from a number. */
export function Pixels(value)
{
    return `${value}${kit.pixelUnit}`;
}

/** A new element with an optional class name and text. */
export function El(tag, className, text)
{
    const node = document.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (text !== undefined)
    {
        node.textContent = text;
    }
    return node;
}

/** A span holding the text, with the first match of the query wrapped in a mark. */
export function Highlight(text, query)
{
    const span = El(DomTag.Span);
    const needle = query.trim().toLowerCase();
    const matchAt = needle
        ? text.toLowerCase().indexOf(needle)
        : NO_MATCH;
    if (matchAt < 0)
    {
        span.textContent = text;
        return span;
    }
    const matchEnd = matchAt + needle.length;
    span.append(
        text.slice(0, matchAt),
        El(DomTag.Mark, undefined, text.slice(matchAt, matchEnd)),
        text.slice(matchEnd),
    );
    return span;
}
