// The one place that combines every modifier on a stat or card: each modifier says how it
// combines (replace, add, multiply, max, min) and its priority, and the stack resolves them
// lowest priority first, then in the configured order of the modes. The result carries a
// step per modifier so Studio can print "Smash 8 +1 Great sword +1 Grit = 10". Modes, their
// order and the default priority live in games/ashenspire/content/entityModifiers.json.
import { entityModifiers as config } from './effectConfig.js';

const { stacking } = config;
const FIELDS = stacking.fields;
const MODE_ORDER = stacking.modes;

const MODE_RULES = {
    replace: (value, amount) => amount,
    add: (value, amount) => value + amount,
    multiply: (value, amount) => value * amount,
    max: (value, amount) => Math.max(value, amount),
    min: (value, amount) => Math.min(value, amount),
};

/** The combine modes a modifier may name, in resolution order. */
export const COMBINE_MODES = Object.freeze([...MODE_ORDER]);

/** The sign printed before a mode's step. */
export const COMBINE_LABELS = Object.freeze({ ...stacking.labels });

function modeOf(rule)
{
    const named = rule[FIELDS.combine] ?? stacking.legacyOps[rule[FIELDS.legacyOp]];
    return Object.hasOwn(MODE_RULES, named)
        ? named
        : stacking.defaultMode;
}

function priorityOf(rule)
{
    return rule[FIELDS.priority] ?? stacking.defaultPriority;
}

// A formula amount is read through `readAmount` (the combat's reader); without one it is no number.
function amountOf(rule, readAmount)
{
    const raw = rule.delta ?? rule.amount ?? rule.value;
    return readAmount && raw !== null && typeof raw === 'object'
        ? Number(readAmount(raw))
        : Number(raw);
}

function compareRules(first, second)
{
    return (priorityOf(first.rule) - priorityOf(second.rule))
        || (MODE_ORDER.indexOf(first.mode) - MODE_ORDER.indexOf(second.mode))
        || (first.index - second.index);
}

function liveRules(modifiers, target, predicateCheck, readAmount)
{
    return (modifiers || [])
        .map((rule, index) => (
            {
                rule,
                index,
                mode: rule ? modeOf(rule) : null,
            }
        ))
        .filter(({ rule }) => rule && rule.target === target)
        .filter(({ rule }) => !rule.if || (predicateCheck && predicateCheck(rule.if)))
        .filter(({ rule }) => Number.isFinite(amountOf(rule, readAmount)))
        .sort(compareRules);
}

function stepOf({ rule, mode }, before, readAmount)
{
    const amount = amountOf(rule, readAmount);
    return {
        mode,
        amount,
        priority: priorityOf(rule),
        source: rule[FIELDS.source] ?? null,
        before,
        after: MODE_RULES[mode](before, amount),
    };
}

/**
 * Resolves the modifiers aimed at `target` over `base`: { base, value, steps }, one step per
 * modifier that applied ({ mode, amount, priority, source, before, after }).
 */
export function ResolveModifierStack(
    modifiers,
    target,
    base,
    predicateCheck = null,
    readAmount = null,
)
{
    const steps = [];
    let value = base;
    for (const live of liveRules(modifiers, target, predicateCheck, readAmount))
    {
        const step = stepOf(live, value, readAmount);
        steps.push(step);
        value = step.after;
    }
    return {
        base,
        value,
        steps,
    };
}
