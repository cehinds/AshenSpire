// An add control for a section header: just the glyph at rest, the glyph and its word on hover
// or focus, the glyph sliding left as the word opens. Words and glyph come from the caller.
// The click is not stopped here; a header that folds on click stops it for its actions.
import config from './expandAddButton.json' with { type: 'json' };
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from './el.js';
import { EnsureStyles } from './styleLink.js';

const { classes } = config;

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
    EnsureStyles(import.meta.url, config.stylesheet);
    const button = El(DomTag.Button, [classes.root, extraClass].filter(Boolean).join(config.classSeparator));
    button.type = config.buttonType;
    button.title = tip;
    button.setAttribute(config.ariaLabel, tip);
    button.append(
        El(DomTag.Span, classes.glyph, glyph),
        El(DomTag.Span, classes.word, word),
    );
    button.addEventListener(DomEvent.Click, () => onClick(button));
    return button;
}
