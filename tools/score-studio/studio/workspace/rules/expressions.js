import {
    FORMULA_OPS,
    TriggerEffectRows,
    VocabEntries,
    VOCAB_KINDS,
} from '../../../engineAdapter.js';
import { RuleProblems } from '../ruleSimulation.js';
import config from './debug.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };

const docs = VocabEntries(VOCAB_KINDS.values);
const effects = new Map(TriggerEffectRows().map(row => [row.id, row.arguments]));

/**
 * Inspect the engine's typed input ports for one operation.
 * @param {string} operation Action vocabulary ID.
 * @returns {object[]} Declared input definitions.
 */
export function EffectInputs(operation)
{
    return effects.get(operation) ?? [];
}

function acceptsNumber(operation, key)
{
    const input = EffectInputs(operation).find(port => port.name === key);
    return input?.type === config.types.number;
}

function collect(
    effect,
    path,
    slots,
)
{
    if (!effect || typeof effect !== typeof {})
    {
        return;
    }
    for (const [key, value] of Object.entries(effect))
    {
        const next = [...path, key];
        if (acceptsNumber(effect.op, key) && (Number.isFinite(value) || value?.f))
        {
            slots.push({
                path: next,
                expression: value,
                op: effect.op,
            });
        }
        else if (Array.isArray(value))
        {
            value.forEach((child, index) =>
                collect(
                    child,
                    [...next, index],
                    slots,
                )
            );
        }
    }
}

/**
 * Find typed numeric inputs, including action branches inside composed effects.
 * @param {object} card Detached draft.
 * @returns {object[]} Stable paths into the current trigger list.
 */
export function FormulaSlots(card)
{
    const slots = [];
    (card.triggers ?? []).forEach((row, index) =>
    {
        (row.do ?? []).forEach((effect, position) =>
            collect(
                effect,
                [
                    index,
                    config.actionList,
                    position,
                ],
                slots,
            )
        );
    });
    return slots;
}

/**
 * Replace one field on a detached list, then validate it against the real card grammar.
 * @param {object} card Draft with all extension fields.
 * @param {object} change Selected field and parsed number or formula.
 * @returns {object[]} Validated trigger list.
 */
export function FormulaRules(card, { path, expression })
{
    const matches = slot => JSON.stringify(slot.path) === JSON.stringify(path);
    if (!FormulaSlots(card).some(matches))
    {
        throw new Error(config.words.invalidLink);
    }
    if (!Number.isFinite(expression) && !FORMULA_OPS.includes(expression?.f))
    {
        throw new Error(config.words.error);
    }
    const rules = structuredClone(card.triggers);
    const effect = path.slice(0, -1).reduce((parent, key) => parent[key], rules);
    effect[path.at(-1)] = structuredClone(expression);
    const issues = RuleProblems(rules);
    if (issues.length)
    {
        throw new Error(issues.join(author.line));
    }
    return rules;
}

/**
 * Match function names or documentation against the engine's current vocabulary.
 * @param {string} query Search text.
 * @returns {object[]} Supported operations and help text.
 */
export function Suggestions(query)
{
    const search = query.trim().toLowerCase();
    return docs.filter(row =>
        FORMULA_OPS.includes(row.id)
        && [row.id, row.words].join(author.space).toLowerCase().includes(search)
    );
}

/**
 * Create an editable expression, wrapping the current field when the template accepts an input.
 * @param {string} operation Selected function.
 * @param {object} options Entity and existing expression.
 * @returns {object} Detached numeric expression.
 */
export function Example(operation, { entity, expression })
{
    const example = structuredClone(config.examples[operation] ?? {});
    if (example.of)
    {
        example.of = entity;
    }
    const fill = value =>
        value === config.valueToken
            ? structuredClone(expression)
            : value;
    if (example.args)
    {
        example.args = example.args.map(fill);
    }
    if (Object.hasOwn(example, config.base))
    {
        example.base = fill(example.base);
    }
    return { f: operation, ...example };
}
