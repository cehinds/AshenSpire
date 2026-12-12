// What a preview row of a composed effect (repeat, if/else, for each, chance) reports: the rows of
// the children it would run, and their total when they all deal or apply the same kind of amount.
const NONE = 0;
const ONE = 1;

export const TOP_DEPTH = 0;
export const COMPOSE_STEP = 1;
export const NO_INDEX = -1;
export const FIRST_ROW = 0;

export function MaxComposeDepth(combat)
{
    return combat.registries.balance.combatRules.compose.maxDepth;
}

function totalOf(running)
{
    const kinds = new Set(running.map(({ row }) => row.op));
    const numeric = running.every(({ row }) => typeof row.value === 'number');
    if (!running.length)
    {
        return NONE;
    }
    return kinds.size === ONE && numeric
        ? running.reduce((sum, { row }) => sum + row.value, NONE)
        : null;
}

/** Fills a composed row: its children's rows and, when they agree on a kind, their total. */
export function ComposedEntry(entry, planned)
{
    entry.children = planned.map(({ row }) => row).filter(Boolean);
    entry.value = totalOf(planned.filter(({ holds, row }) => holds && row));
}
