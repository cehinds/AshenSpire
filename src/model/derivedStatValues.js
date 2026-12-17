// The values of a fight's enabled custom derived-stat rows, stamped on an entity as `derivedStats`.
import { statRowValue } from './derivedStats.js';
import { CustomRuleIdsOf } from './derivedStatCustomRows.js';
import { statRow } from './statRows.js';

const DEFAULT_LEVEL = 1;

function levelOf(ctx)
{
    return Number.isInteger(ctx.characterLevel) ? ctx.characterLevel : DEFAULT_LEVEL;
}

function rowValueOf(ctx, entity, id, attributes)
{
    const run = {
        derivedStatRuleSnapshot: ctx.derivedStatRuleSnapshot,
        class: entity?.classId,
    };
    const row = statRow(ctx.registries, run, id);
    if (!row)
    {
        return undefined;
    }
    const receipt = statRowValue(row, {
        attributes,
        level: levelOf(ctx),
        statId: id,
        lenientAttributes: true,
    });
    return receipt.value;
}

/**
 * Every enabled custom row of the fight's table priced at the given attributes, by row id.
 * @param {object} ctx The combat.
 * @param {object} entity The player.
 * @param {object} attributes The entity's current attributes.
 * @returns {object|null} Row values, or null when the table has no enabled custom row.
 */
export function DerivedStatValues(ctx, entity, attributes)
{
    const table = ctx.derivedStatRuleSnapshot?.rules;
    const ids = CustomRuleIdsOf(table).filter(id => table.rules[id]?.enabled !== false);
    if (ids.length === 0)
    {
        return null;
    }
    const values = {};
    for (const id of ids)
    {
        const value = rowValueOf(ctx, entity, id, attributes);
        if (Number.isFinite(value))
        {
            values[id] = value;
        }
    }
    return values;
}
