// An add control for a section header: just the glyph at rest, the glyph and its word on hover
// or focus, the glyph sliding left as the word opens. Words and glyph come from the caller.
// The click is not stopped here; a header that folds on click stops it for its actions.
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from './el.js';
import { EnsureStyles } from './styleLink.js';

const STYLESHEET = 'expandAddButton.css';
const CLASS_NAME = 'eab';
const GLYPH_CLASS = 'eab-glyph';
const WORD_CLASS = 'eab-word';
const ARIA_LABEL = 'aria-label';
const BUTTON_TYPE = 'button';

/**
 * `glyph` and `word` are what shows; `tip` is the hover text and the accessible name;
 * `onClick(button)` gets the button so a picker can anchor to it.
 */
export function ExpandingAddButton({
    glyph,
    word,
    tip,
    onClick,
    extraClass = '',
})
{
    EnsureStyles(import.meta.url, STYLESHEET);
    const button = El(DomTag.Button, `${CLASS_NAME} ${extraClass}`.trim());
    button.type = BUTTON_TYPE;
    button.title = tip;
    button.setAttribute(ARIA_LABEL, tip);
    button.append(
        El(DomTag.Span, GLYPH_CLASS, glyph),
        El(DomTag.Span, WORD_CLASS, word),
    );
    button.addEventListener(DomEvent.Click, () => onClick(button));
    return button;
}
