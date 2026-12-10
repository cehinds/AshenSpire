// The values of every row of a fight's derived-stat table, stamped on an entity as `derivedStats`.
import { DerivedStatIdsOf, statRowValue } from './derivedStats.js';
import { CustomRulesEnabled } from './derivedStatCustomRows.js';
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
 * Every row of the fight's table priced at the given attributes, by row id.
 * @param {object} ctx The combat.
 * @param {object} entity The player.
 * @param {object} attributes The entity's current attributes.
 * @returns {object|null} Row values, or null before the custom ruleset or without a snapshot.
 */
export function DerivedStatValues(ctx, entity, attributes)
{
    const table = ctx.derivedStatRuleSnapshot?.rules;
    if (!table || !CustomRulesEnabled(table.rulesetVersion))
    {
        return null;
    }
    const values = {};
    for (const id of DerivedStatIdsOf(table))
    {
        const value = rowValueOf(ctx, entity, id, attributes);
        if (Number.isFinite(value))
        {
            values[id] = value;
        }
    }
    return values;
}
