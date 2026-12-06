// The shared rule of a shrink-only baseline: a register run may lower a max, never raise one.
// A value above its max (or a new one above the unlisted max) is refused unless allowRaise is set.

// The next max for one value, and whether a raise was refused.
export function RatchetMax(previous, found, allowRaise)
{
    const raised = found > previous;
    const refused = raised && !allowRaise;
    return {
        next: refused
            ? previous
            : found,
        refused,
    };
}
