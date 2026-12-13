import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import config from './debug.json' with { type: 'json' };

const {
    flags,
    pattern,
    tokens,
} = config.syntax;

/**
 * Highlight JSON tokens as text nodes, without evaluating code or interpreting markup.
 * @param {string} source Editable JSON.
 * @returns {HTMLElement} Colour-coded rendering.
 */
export function Highlight(source)
{
    const output = El(DomTag.Pre, config.styles.highlight);
    let offset = 0;
    for (const match of source.matchAll(new RegExp(pattern, flags)))
    {
        const group = match.slice(1).findIndex(Boolean);
        const text = source.slice(offset, match.index);
        output.append(
            El(
                DomTag.Span,
                '',
                text,
            ),
            El(
                DomTag.Span,
                tokens[group],
                match[0],
            ),
        );
        offset = match.index + match[0].length;
    }
    output.append(El(
        DomTag.Span,
        '',
        source.slice(offset),
    ));
    return output;
}
