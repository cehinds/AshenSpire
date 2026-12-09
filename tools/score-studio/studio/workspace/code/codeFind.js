// Pure in-file search model and inline .code-find bar for the Code editor.
import config from './codeFind.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';

const {
    classes,
    glyphs,
    attributes,
    textKeys,
    lineBreak,
    zero,
    one,
    minusOne,
    maxMatches,
} = config;

function countBreaks(text, from, to)
{
    let breaks = zero;
    let at = text.indexOf(lineBreak, from);
    while (at !== minusOne && at < to)
    {
        breaks += one;
        at = text.indexOf(lineBreak, at + one);
    }
    return breaks;
}

/** Case-insensitive matches of `query` in `text`: [{ start, end, line }]. */
export function FindMatches(text, query)
{
    if (!text || !query)
    {
        return [];
    }
    const haystack = text.toLowerCase();
    const needle = query.toLowerCase();
    const results = [];
    let from = zero;
    let scannedTo = zero;
    let line = one;
    while (results.length < maxMatches)
    {
        const at = haystack.indexOf(needle, from);
        if (at === minusOne)
        {
            break;
        }
        line += countBreaks(text, scannedTo, at);
        scannedTo = at;
        results.push({
            start: at,
            end: at + needle.length,
            line,
        });
        from = at + Math.max(one, needle.length);
    }
    return results;
}

/** Wraps `currentIndex + step` into `[0, count - 1]`, or -1 when `count` is 0. */
export function NextMatchIndex(count, currentIndex, step)
{
    if (count <= zero)
    {
        return minusOne;
    }
    const base = currentIndex < zero ? zero : currentIndex;
    return ((base + step) % count + count) % count;
}

/** Index of the first match starting at or after `offset`, else 0 (or -1 when empty). */
export function MatchNearOffset(matches, offset)
{
    if (!matches.length)
    {
        return minusOne;
    }
    const at = matches.findIndex((match) => match.start >= offset);
    return at === minusOne ? zero : at;
}

function makeButton(glyph, tipKey, onClick)
{
    const button = El(DomTag.Button, classes.button, glyph);
    button.title = StudioText(tipKey);
    button.setAttribute(DomAttr.ariaLabel, StudioText(tipKey));
    button.addEventListener(DomEvent.Click, onClick);
    return button;
}

function bindInputKeys(input, onStep, onClose)
{
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            onStep(event.shiftKey ? minusOne : one);
            return;
        }
        if (event.key === KeyName.Escape)
        {
            event.preventDefault();
            onClose();
        }
    });
}

/** Builds the inline .code-find bar and returns { bar, input, setCount }. */
export function BuildFindBar({ initialQuery, onQuery, onStep, onClose })
{
    const bar = El(DomTag.Div, classes.bar);
    const input = El(DomTag.Input, classes.input);
    input.type = attributes.searchType;
    input.placeholder = StudioText(textKeys.placeholder);
    input.setAttribute(DomAttr.ariaLabel, StudioText(textKeys.ariaLabel));
    input.value = initialQuery;
    const count = El(DomTag.Span, classes.count);
    const prev = makeButton(glyphs.prev, textKeys.prevTip, () => onStep(minusOne));
    const next = makeButton(glyphs.next, textKeys.nextTip, () => onStep(one));
    const close = makeButton(glyphs.close, textKeys.closeTip, onClose);
    input.addEventListener(DomEvent.Input, () => onQuery(input.value));
    bindInputKeys(input, onStep, onClose);
    bar.append(input, count, prev, next, close);
    return {
        bar,
        input,
        setCount(index, total, hasQuery)
        {
            const empty = hasQuery && total === zero;
            count.classList.toggle(classes.countNone, empty);
            prev.disabled = total === zero;
            next.disabled = total === zero;
            if (!hasQuery)
            {
                count.textContent = '';
                return;
            }
            count.textContent = empty
                ? StudioText(textKeys.none)
                : StudioText(textKeys.count, {
                    current: index + one,
                    total,
                });
        },
    };
}
