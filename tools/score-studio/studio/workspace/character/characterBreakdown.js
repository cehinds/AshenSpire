// Prints how modifiers stacked onto a value, one step each: "Smash 8 +1 Great sword = 9".
import { COMBINE_LABELS } from '../../../engineAdapter.js';
import words from './characterBreakdown.json' with { type: 'json' };

const { equals, space, sourceFallback } = words;

/** Joins a breakdown line under a cell's existing tooltip. */
export const BREAKDOWN_LINE_BREAK = words.lineBreak;

function stepText(step)
{
    const sign = COMBINE_LABELS[step.mode];
    return [sign + step.amount, step.source ?? sourceFallback].join(space);
}

/** The breakdown line of a resolved stack: name, base, each step, then the total. */
export function BreakdownText(name, resolved)
{
    if (!resolved.steps.length)
    {
        return '';
    }
    return [
        name,
        resolved.base,
        ...resolved.steps.map(stepText),
        equals,
        resolved.value,
    ].join(space);
}
