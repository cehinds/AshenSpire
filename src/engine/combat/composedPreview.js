// What a preview row of a composed effect (repeat, if/else, for each, chance) reports: the rows of
// the children it would run, and their total when they all deal or apply the same kind of amount.
const NONE = 0;
const ONE = 1;
const DAMAGE_OP = 'damage';

export const TOP_DEPTH = 0;
export const COMPOSE_STEP = 1;
export const NO_INDEX = -1;
export const FIRST_ROW = 0;

export function MaxComposeDepth(combat)
{
    return combat.registries.balance.combatRules.compose.maxDepth;
}

// A damage row's amount is one hit; what it deals is all its hits.
function amountOf(row)
{
    return row.op === DAMAGE_OP && typeof row.totalDamage === 'number'
        ? row.totalDamage
        : row.value;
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
        ? running.reduce((sum, { row }) => sum + amountOf(row), NONE)
        : null;
}

/** Fills a composed row: its children's rows and, when they agree on a kind, their total. */
export function ComposedEntry(entry, planned)
{
    entry.children = planned.map(({ row }) => row).filter(Boolean);
    entry.value = totalOf(planned.filter(({ holds, row }) => holds && row));
}

/** What a composed child's step adds to its meta: the row it walks and its path in the card. */
export function StepMeta(step)
{
    const { each, effectPath } = step.meta;
    return {
        ...(each ? { each } : {}),
        effectPath,
    };
}
