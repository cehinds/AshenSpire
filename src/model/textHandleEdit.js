// What a hand edit writes for a text part: a size multiplier from a scale, a vertical offset from
// a move. Pure, so the same numbers come out in Studio and in tests.
import { SnapToGrid } from './snapGrid.js';
import words from './textHandleEdit.json' with { type: 'json' };

function rounded(value)
{
    return Math.round(value * words.decimals) / words.decimals;
}

/** A stored number, or the fallback when it is blank or not a number. */
export function NumberOr(value, fallback)
{
    const number = Number(value);
    return value === words.blank || value === undefined || !Number.isFinite(number)
        ? fallback
        : number;
}

/** The size multiplier after scaling the one the part started with by a factor. */
export function ScaleAfter(start, factor, snapOff)
{
    const wanted = start * factor;
    const stepped = snapOff
        ? wanted
        : Math.round(wanted / words.scaleStep) * words.scaleStep;
    return rounded(Math.min(words.maxScale, Math.max(words.minScale, stepped)));
}

/** The vertical offset in cqw after a move of delta cqw from the one the part started with. */
export function OffsetAfter(start, delta, snapOff)
{
    return delta === 0
        ? start
        : SnapToGrid(start + delta, [], snapOff);
}

/** The multiplier a part with none set starts from. */
export const UnscaledSize = words.unscaled;
