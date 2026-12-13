// What a preview row of a composed effect (repeat, if/else, for each, chance) reports: the rows of
// the children it would run, and their total when they all deal or apply the same kind of amount.
const NONE = 0;
const ONE = 1;

export const NOT_FOUND = NONE - ONE;
export const NO_AMOUNT = NONE;
export const ONE_ENTRY = ONE;
export const TOP_DEPTH = NONE;
export const COMPOSE_STEP = ONE;
export const NO_INDEX = NOT_FOUND;

export function IsComposedOp(combat, op)
{
    return composeRules(combat).previewOps.includes(op);
}

function composeRules(combat)
{
    return combat.registries.balance.combatRules.compose;
}

export function MaxComposeDepth(combat)
{
    return composeRules(combat).maxDepth;
}

// A damage row's amount is one hit; what it deals is all its hits.
function amountOf(row, damageOp)
{
    return row.op === damageOp && Number.isFinite(row.totalDamage)
        ? row.totalDamage
        : row.value;
}

function totalOf(running, damageOp)
{
    const kinds = new Set(running.map(({ row }) => row.op));
    const numeric = running.every(({ row }) => Number.isFinite(row.value));
    if (!running.length)
    {
        return NONE;
    }
    return kinds.size === ONE && numeric
        ? running.reduce((sum, { row }) => sum + amountOf(row, damageOp), NONE)
        : null;
}

/** Fills a composed row: its children's rows and, when they agree on a kind, their total. */
export function ComposedEntry(combat, entry, planned)
{
    entry.children = planned.map(({ row }) => row).filter(Boolean);
    entry.value = totalOf(
        planned.filter(({ holds, row }) => holds && row),
        composeRules(combat).damageOp,
    );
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
