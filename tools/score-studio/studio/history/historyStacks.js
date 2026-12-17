// The undo and redo stacks for a jump through history. Pure, so it runs in tests.
const NONE = 0;
const FIRST = 0;
const SKIP_TARGET = 1;

/**
 * Takes `count` states off `source` (clamped), puts the current state and the skipped ones on
 * `destination` in the order a step back would have left them, and returns the state to restore
 * (null when `source` is empty).
 */
export function JumpStacks({ source, destination, count, current })
{
    const steps = Math.min(count, source.length);
    if (steps <= NONE)
    {
        return null;
    }
    const taken = source.splice(source.length - steps, steps);
    destination.push(current, ...taken.slice(SKIP_TARGET).reverse());
    return taken[FIRST];
}
