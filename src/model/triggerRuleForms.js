// src/model/triggerRuleForms.js — reads the older and newer spellings of a triggered rule's
// parts as one form, for the evaluator and the text form alike. Pure, no engine state.
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { triggerRuleShapeConfig } from '../content/generated/triggerRuleShapeConfig.js';
import { COMBAT_OPCODES } from './schemas.js';

const {
    combinators: COMBINATORS,
    limits: LIMITS,
    objectType: OBJECT_TYPE,
    numbers: NUMS,
    flags: FLAGS,
    ops: ATTRIBUTE_OPS,
    opAliases: OP_ALIASES,
} = attributeTriggersConfig;
const {
    actionFields: ACTION_FIELDS,
    refusedOps: { ops: REFUSED_OPS },
} = triggerRuleShapeConfig;

const ATTRIBUTE_OP_NAMES = [...ATTRIBUTE_OPS, ...Object.keys(OP_ALIASES)];

/** The opcodes of the game's effect grammar a rule's do may run as a raw effect. */
export const RULE_EFFECT_OPS = Object.freeze(
    COMBAT_OPCODES.filter(op => !REFUSED_OPS.includes(op)),
);

/** The ops a rule's do may name: the attribute ops and aliases, and the raw effect opcodes. */
export const RULE_ACTION_OPS = Object.freeze(
    [...new Set([...ATTRIBUTE_OP_NAMES, ...RULE_EFFECT_OPS])],
);

function isPlainObject(value)
{
    return Boolean(value) && typeof value === OBJECT_TYPE && !Array.isArray(value);
}

/** The event names a `when` lists: one name, or the names of an any-of. */
export function RuleWhenNames(when)
{
    if (isPlainObject(when))
    {
        const names = when[COMBINATORS.any];
        return Array.isArray(names)
            ? names
            : [];
    }
    return when
        ? [when]
        : [];
}

function isLimitEntry(entry)
{
    return Boolean(entry)
        && Object.hasOwn(LIMITS.counters, entry.per)
        && Number.isInteger(entry.max)
        && entry.max > NUMS.zero;
}

function legacyLimitEntries(limit)
{
    if (!isPlainObject(limit))
    {
        return [];
    }
    return LIMITS.legacy
        .map(spec =>
        {
            const value = limit[spec.key];
            const applies = spec.max === undefined
                ? Number.isInteger(value)
                : Boolean(value);
            return applies
                ? {
                    per: spec.per,
                    max: spec.max ?? value,
                }
                : null;
        })
        .filter(isLimitEntry);
}

/** The rule's limits as { per, max }: the older `limit` object first, then the `limits` list. */
export function RuleLimitEntries(rule)
{
    const listed = Array.isArray(rule?.limits)
        ? rule.limits.filter(isLimitEntry)
        : [];
    return [...legacyLimitEntries(rule?.limit), ...listed];
}

/** The rule's odds as percentages: a number, { chancePct }, or a list of numbers or { pct }. */
export function RuleOddsChances(odds)
{
    const listed = Array.isArray(odds)
        ? odds
        : [odds];
    return listed
        .map(entry => (
            isPlainObject(entry)
                ? (entry.pct ?? entry.chancePct)
                : entry
        ))
        .filter(Number.isFinite);
}

/** The scale, flat and scale-by-attribute an action amount reads, with the defaults applied. */
export function ActionAmountParts(action)
{
    const scaleByAttribute = action?.scaleByAttribute !== FLAGS.no;
    const defaultScale = scaleByAttribute
        ? NUMS.one
        : NUMS.zero;
    return {
        scaleByAttribute,
        scale: Number.isFinite(action?.scale)
            ? action.scale
            : defaultScale,
        flat: Number.isFinite(action?.flat)
            ? action.flat
            : NUMS.zero,
    };
}

/** An `if` node split into its all, any and not parts and the leaf keys beside them. */
export function SplitCondition(node)
{
    const {
        [COMBINATORS.all]: allParts,
        [COMBINATORS.any]: anyParts,
        [COMBINATORS.not]: notPart,
        ...leaf
    } = isPlainObject(node)
        ? node
        : {};
    return {
        allParts,
        anyParts,
        notPart,
        leaf,
    };
}

/**
 * True when a do entry is one effect object of the game's grammar, enqueued as written. An entry
 * of an attribute op that holds only the amount-form fields is the older form, not a raw effect.
 */
export function IsRawEffectAction(action)
{
    if (!isPlainObject(action) || !RULE_EFFECT_OPS.includes(action.op))
    {
        return FLAGS.no;
    }
    const isAttributeOp = ATTRIBUTE_OP_NAMES.includes(action.op);
    const hasEffectField = Object.keys(action).some(field => !Object.hasOwn(ACTION_FIELDS, field));
    return !isAttributeOp || hasEffectField;
}
