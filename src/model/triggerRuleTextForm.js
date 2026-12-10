// src/model/triggerRuleTextForm.js — the one canonical shape a triggered rule has in its text
// form: { when, if, limits, odds, do } with the older spellings folded in and parts that change
// nothing dropped. Format writes it, Parse returns it, and tests compare it. Pure.
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { triggerRuleShapeConfig } from '../content/generated/triggerRuleShapeConfig.js';
import { triggerRuleText as TEXT } from '../content/generated/triggerRuleText.js';
import {
    ActionAmountParts,
    RuleLimitEntries,
    RuleOddsChances,
    IsRawEffectAction,
    RuleWhenNames,
    SplitCondition,
} from './triggerRuleForms.js';
import { FoldsActionRounding, IsStatFormula, NormalizeActionFormula } from './actionFormula.js';

const {
    combinators: COMBINATORS,
    predicateKey: { key: PREDICATE_KEY },
    opAliases: OP_ALIASES,
    defaultTarget: DEFAULT_TARGET,
    defaultRounding: DEFAULT_ROUNDING,
    percentScale: PERCENT_SCALE,
    objectType: OBJECT_TYPE,
    numbers: NUMS,
} = attributeTriggersConfig;
const {
    conditionFields: CONDITION_FIELDS,
    types: TYPES,
} = triggerRuleShapeConfig;
const {
    opArguments: OP_ARGUMENTS,
    targetlessOps: TARGETLESS_OPS,
} = TEXT;

function isPlainObject(value)
{
    return Boolean(value) && typeof value === OBJECT_TYPE && !Array.isArray(value);
}

function isUsableLeaf(key, value)
{
    const type = CONDITION_FIELDS[key];
    if (type === TYPES.number)
    {
        return Number.isFinite(value);
    }
    return type === TYPES.string && typeof value === TYPES.string && value !== TEXT.syntax.empty;
}

function isSingleKey(node, key)
{
    return isPlainObject(node) && Object.keys(node).length === 1 && Array.isArray(node[key]);
}

/**
 * Joins condition nodes under all or any. Nested nodes of the same word are flattened; null is
 * a part that always holds, so it drops out of an all and makes an any hold.
 */
export function JoinConditionNodes(word, parts)
{
    const flat = parts.flatMap(part => (
        isSingleKey(part, word)
            ? part[word]
            : [part]
    ));
    const isAll = word === COMBINATORS.all;
    const kept = flat.filter(part => part !== null);
    if (!isAll && kept.length < flat.length)
    {
        return null;
    }
    if (kept.length === NUMS.zero)
    {
        return isAll
            ? null
            : { [word]: [] };
    }
    return kept.length === NUMS.one
        ? kept[0]
        : { [word]: kept };
}

function negateNode(node)
{
    if (node === null)
    {
        return { [COMBINATORS.any]: [] };
    }
    return isSingleKey(node, COMBINATORS.any) && node[COMBINATORS.any].length === NUMS.zero
        ? null
        : { [COMBINATORS.not]: node };
}

/** The `if` as nested all / any / not over single-key leaves, or null when it asks nothing. */
export function NormalizeCondition(node)
{
    if (!isPlainObject(node))
    {
        return null;
    }
    if (typeof node[PREDICATE_KEY] === TYPES.string)
    {
        return { ...node };
    }
    const {
        allParts,
        anyParts,
        notPart,
        leaf,
    } = SplitCondition(node);
    const parts = [];
    if (Array.isArray(allParts))
    {
        parts.push(JoinConditionNodes(COMBINATORS.all, allParts.map(NormalizeCondition)));
    }
    if (Array.isArray(anyParts))
    {
        parts.push(JoinConditionNodes(COMBINATORS.any, anyParts.map(NormalizeCondition)));
    }
    if (notPart !== undefined)
    {
        parts.push(negateNode(NormalizeCondition(notPart)));
    }
    const leaves = Object.entries(leaf)
        .filter(([key, value]) => isUsableLeaf(key, value))
        .map(([key, value]) => ({ [key]: value }));
    return JoinConditionNodes(COMBINATORS.all, [...parts, ...leaves]);
}

function normalizeWhen(when)
{
    const names = RuleWhenNames(when).filter(name => typeof name === TYPES.string);
    if (names.length === NUMS.zero)
    {
        return undefined;
    }
    return names.length === NUMS.one
        ? names[0]
        : { [COMBINATORS.any]: names };
}

function normalizeOdds(odds)
{
    return RuleOddsChances(odds)
        .filter(pct => pct < PERCENT_SCALE)
        .map(pct => ({ pct }));
}

/** One action with its op alias folded in, its amount spelled out, and defaults filled. */
export function NormalizeAction(action)
{
    const op = OP_ALIASES[action.op] || action.op;
    const argumentField = OP_ARGUMENTS[op];
    const {
        scaleByAttribute,
        scale,
        flat,
    } = ActionAmountParts(action);
    const scales = scaleByAttribute && scale !== NUMS.zero;
    const keepsRounding = Boolean(action.rounding)
        && action.rounding !== DEFAULT_ROUNDING
        && !FoldsActionRounding(action.formula);
    const amount = IsStatFormula(action.formula)
        ? { formula: NormalizeActionFormula(action.formula, action.rounding) }
        : {
            scaleByAttribute: scales,
            ...(scales
                ? { scale }
                : {}),
            flat,
        };
    return {
        op,
        ...(argumentField && action[argumentField]
            ? { [argumentField]: action[argumentField] }
            : {}),
        ...(TARGETLESS_OPS.includes(op)
            ? {}
            : { target: action.target || DEFAULT_TARGET }),
        ...amount,
        ...(keepsRounding
            ? { rounding: action.rounding }
            : {}),
        ...(action.thisTurn === true
            ? { thisTurn: true }
            : {}),
    };
}

function normalizeActions(actions)
{
    const list = Array.isArray(actions)
        ? actions
        : [actions];
    return list
        .filter(action => isPlainObject(action) && action.op)
        .map(action => (
            IsRawEffectAction(action)
                ? { ...action }
                : NormalizeAction(action)
        ));
}

/** The rule's when, if, limits, odds and do in canonical form; an empty clause is left out. */
export function NormalizeTriggerRule(rule)
{
    const clauses = {
        when: normalizeWhen(rule?.when),
        if: NormalizeCondition(rule?.if) ?? undefined,
        limits: RuleLimitEntries(rule),
        odds: normalizeOdds(rule?.odds),
        do: normalizeActions(rule?.do),
    };
    return Object.fromEntries(Object.entries(clauses).filter(([, clause]) => (
        clause !== undefined
        && !(Array.isArray(clause) && clause.length === NUMS.zero)
    )));
}
