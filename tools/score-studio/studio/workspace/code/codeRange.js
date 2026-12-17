// The range the Code view marks for the record Studio selected: the lines of the record's value
// in the file's text, drawn as a band over the editor that flashes once and then stays faint.
// No editor library, so the band is a positioned element; lines are a fixed height.
import navigation from '../config/codeNavigation.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { PathRange } from './codeJsonPath.js';
import { LineHeightAt, LineTopOffset } from './codeWrap.js';
import { DomTag } from '../../kit/dom.js';

const { follow, classes } = navigation;
const PIXELS = 'px';
const MILLISECONDS = 'ms';
const ANIMATION_DELAY = 'animationDelay';
const ZERO = 0;
const LINE_BREAK = '\n';
const FIRST_LINE = 1;
const marks = new Map();
let scrollPath = null;

/** Marks the record's range in the file; the next draw of that file scrolls to it and flashes. */
export function MarkRecordRange(path, recordPath)
{
    marks.set(path, {
        recordPath,
        since: Date.now(),
    });
    scrollPath = path;
}

/** The range marked in the file's text now ({ start, end, startLine, endLine }), or null. */
export function MarkedRange(path, text)
{
    const mark = marks.get(path);
    const range = mark
        ? PathRange(text, mark.recordPath)
        : null;
    return range && {
        ...range,
        whole: range.startLine <= FIRST_LINE && range.endLine >= text.split(LINE_BREAK).length,
    };
}

/** True while a scroll to the file's marked range is waiting (it is not taken). */
export function ScrollRequested(path)
{
    return scrollPath === path;
}

/** True once for the file a mark was just made in: its next draw should scroll to the range. */
export function TakeScrollRequest(path)
{
    if (scrollPath !== path)
    {
        return false;
    }
    scrollPath = null;
    return true;
}

function flashElapsed(path)
{
    const mark = marks.get(path);
    return mark
        ? Date.now() - mark.since
        : follow.highlightMs;
}

/** The band element for the file: it carries the flash class while the flash is still running. */
export function BuildRangeBand(path)
{
    const band = El(DomTag.Div, classes.rangeBand);
    const elapsed = flashElapsed(path);
    if (elapsed < follow.highlightMs)
    {
        band.classList.add(classes.flash);
        band.style[ANIMATION_DELAY] = `${-elapsed}${MILLISECONDS}`;
    }
    return band;
}

/** Puts the band over the lines of the range, given the editor's line height and scroll. */
export function PlaceRangeBand(band, range, metrics)
{
    band.hidden = !range;
    band.classList.toggle(classes.whole, Boolean(range?.whole));
    if (!range)
    {
        return;
    }
    const startTop = LineTopOffset(metrics, range.startLine);
    const endBottom = LineTopOffset(metrics, range.endLine) + LineHeightAt(metrics, range.endLine);
    band.style.top = `${metrics.paddingTop + startTop - metrics.scrollTop}${PIXELS}`;
    band.style.height = `${Math.max(metrics.lineHeight, endBottom - startTop)}${PIXELS}`;
}

/** The scroll position that shows the range's first line a little below the top. */
export function ScrollTopFor(range, lineHeight, metrics = null)
{
    const targetLine = Math.max(FIRST_LINE, range.startLine - follow.scrollLinesAbove);
    if (metrics?.tops)
    {
        return Math.max(ZERO, LineTopOffset(metrics, targetLine));
    }
    return Math.max(ZERO, (range.startLine - follow.scrollLinesAbove) * lineHeight);
}

/**
 * Where a redrawn editor scrolls: nowhere when a line or key reveal is pending (it scrolls itself
 * and wins over the saved position), else to the range once after a follow, else back to where
 * it was. undefined means leave the scroll alone.
 */
export function RestoredScrollTop({
    revealPending,
    scrollToRange,
    range,
    lineHeight,
    metrics,
    saved,
})
{
    if (revealPending)
    {
        return undefined;
    }
    return scrollToRange && range
        ? ScrollTopFor(range, lineHeight, metrics)
        : saved;
}

/** Test seam: forget every mark. */
export function ResetRangeMarks()
{
    marks.clear();
    scrollPath = null;
}
