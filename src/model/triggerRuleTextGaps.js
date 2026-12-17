// src/model/triggerRuleTextGaps.js — what a triggered rule holds that its one-sentence text form
// cannot carry. A rule with no gaps writes and reads back losslessly; with gaps, Studio keeps the
// line read-only so editing the text cannot drop them. Pure.
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { triggerRuleShapeConfig } from '../content/generated/triggerRuleShapeConfig.js';
import { triggerRuleText as TEXT } from '../content/generated/triggerRuleText.js';
import { FieldPath, IndexPath } from './triggerRulePaths.js';
import { SHARED_KINDS, SharedProblems } from './triggerRuleTextShared.js';
import {
    IsRawEffectAction,
    RuleLimitEntries,
    RuleOddsChances,
    RuleWhenNames,
    SplitCondition,
} from './triggerRuleForms.js';
import { IsStatFormula } from './actionFormula.js';

const {
    combinators: COMBINATORS,
    predicateKey: { key: PREDICATE_KEY },
    opAliases: OP_ALIASES,
    defaultRounding: DEFAULT_ROUNDING,
    percentScale: PERCENT_SCALE,
    objectType: OBJECT_TYPE,
    numbers: NUMS,
} = attributeTriggersConfig;
const {
    ruleFields: RULE_FIELDS,
    conditionFields: CONDITION_FIELDS,
    actionFields: ACTION_FIELDS,
    legacyLimitFields: LEGACY_LIMIT_FIELDS,
    limitFields: LIMIT_FIELDS,
    oddsFields: ODDS_FIELDS,
    types: TYPES,
} = triggerRuleShapeConfig;
const {
    gapReasons: REASONS,
    harmlessGapReasons: HARMLESS_REASONS,
    gapFields: FIELDS,
} = TEXT;

function isObject(value)
{
    return Boolean(value) && typeof value === OBJECT_TYPE && !Array.isArray(value);
}

function gap(path, reason)
{
    return {
        path,
        reason,
        harmless: HARMLESS_REASONS.includes(reason),
    };
}

function unknownKeys(value, knownFields, path)
{
    return Object.keys(value)
        .filter(key => !Object.hasOwn(knownFields, key))
        .map(key => gap(FieldPath(path, key), REASONS.unknownField));
}

function whenGaps(when, path, vocab)
{
    const names = RuleWhenNames(when);
    const unknown = names
        .map((name, index) => ({
            name,
            index,
        }))
        .filter(entry => !Object.hasOwn(vocab.events, entry.name))
        .map(entry => gap(IndexPath(path, entry.index), REASONS.unknownEvent));
    const isShapeKnown = typeof when === TYPES.string
        || (isObject(when) && Object.keys(when).every(key => key === COMBINATORS.any));
    return isShapeKnown || names.length === NUMS.zero
        ? unknown
        : [...unknown, gap(path, REASONS.unknownField)];
}

function leafGaps(leaf, path)
{
    return [
        ...unknownKeys(leaf, CONDITION_FIELDS, path),
        ...Object.entries(leaf)
            .filter(([key, value]) => CONDITION_FIELDS[key] !== undefined
                && typeof value !== CONDITION_FIELDS[key])
            .map(([key]) => gap(FieldPath(path, key), REASONS.unusableCondition)),
    ];
}

// A shared predicate or raw effect is writable when the vocabulary has words for all of it.
function sharedGaps(kind, node, path)
{
    return SharedProblems(kind, node).map(problem => gap(
        problem.field === undefined
            ? path
            : FieldPath(path, problem.field),
        problem.reason,
    ));
}

function conditionGaps(node, path)
{
    if (!isObject(node))
    {
        return [gap(path, REASONS.unusableCondition)];
    }
    if (typeof node[PREDICATE_KEY] === TYPES.string)
    {
        return sharedGaps(SHARED_KINDS.predicate, node, path);
    }
    const {
        allParts,
        anyParts,
        notPart,
        leaf,
    } = SplitCondition(node);
    const nested = [
        [COMBINATORS.all, allParts],
        [COMBINATORS.any, anyParts],
    ].filter(([, parts]) => parts !== undefined)
        .flatMap(([word, parts]) => (
            Array.isArray(parts)
                ? parts.flatMap((part, index) =>
                    conditionGaps(part, IndexPath(FieldPath(path, word), index)))
                : [gap(FieldPath(path, word), REASONS.unusableCondition)]
        ));
    const negated = notPart === undefined
        ? []
        : conditionGaps(notPart, FieldPath(path, COMBINATORS.not));
    return [...nested, ...negated, ...leafGaps(leaf, path)];
}

function limitGaps(rule)
{
    const listed = Array.isArray(rule.limits)
        ? rule.limits
        : [];
    const usable = new Set(RuleLimitEntries({ limits: listed }));
    const limitsPath = FieldPath(FIELDS.root, FIELDS.limits);
    const unusable = listed
        .map((entry, index) => ({
            entry,
            index,
        }))
        .filter(({ entry }) => !usable.has(entry))
        .map(({ index }) => gap(IndexPath(limitsPath, index), REASONS.unusableLimit));
    const entryKeys = listed
        .filter(isObject)
        .flatMap((entry, index) => unknownKeys(entry, LIMIT_FIELDS, IndexPath(limitsPath, index)));
    const legacy = isObject(rule.limit)
        ? unknownKeys(rule.limit, LEGACY_LIMIT_FIELDS, FieldPath(FIELDS.root, FIELDS.limit))
        : [];
    return [...unusable, ...entryKeys, ...legacy];
}

function oddsGaps(odds)
{
    const path = FieldPath(FIELDS.root, FIELDS.odds);
    const entries = Array.isArray(odds)
        ? odds
        : [odds];
    const keys = entries
        .filter(isObject)
        .flatMap((entry, index) => unknownKeys(entry, ODDS_FIELDS, IndexPath(path, index)));
    const sure = RuleOddsChances(odds).some(pct => pct >= PERCENT_SCALE)
        ? [gap(path, REASONS.sureOdds)]
        : [];
    return [...keys, ...sure];
}

function actionGaps(action, path, vocab)
{
    if (!isObject(action))
    {
        return [gap(path, REASONS.unknownField)];
    }
    if (IsRawEffectAction(action))
    {
        return sharedGaps(SHARED_KINDS.effect, action, path);
    }
    const op = OP_ALIASES[action.op] || action.op;
    const argumentField = vocab.opArguments[op];
    const unwritableFormula = action.formula !== undefined && !IsStatFormula(action.formula);
    const checks = [
        [unwritableFormula, FieldPath(path, FIELDS.formula), REASONS.formula],
        [!Object.hasOwn(vocab.ops, op), path, REASONS.unknownOp],
        [Boolean(action.target) && !Object.hasOwn(vocab.targets, action.target),
            path, REASONS.unknownTarget],
        [Boolean(action.rounding) && action.rounding !== DEFAULT_ROUNDING
            && !Object.hasOwn(vocab.roundings, action.rounding), path, REASONS.unknownRounding],
        [Boolean(argumentField) && !action[argumentField], path, REASONS.missingArgument],
    ];
    const unknown = unknownKeys(action, ACTION_FIELDS, path)
        .filter(found => !found.path.endsWith(FIELDS.formula));
    return [
        ...checks.filter(([failed]) => failed).map(([, at, reason]) => gap(at, reason)),
        ...unknown,
    ];
}

/**
 * Every part of the rule the sentence cannot say, as { path, reason, harmless }. A harmless gap
 * (odds of 100 or more, which always pass) changes nothing when dropped; with no other gaps the
 * rule writes and reads back with the same behaviour.
 */
export function RuleTextGaps(rule, vocab)
{
    if (!isObject(rule))
    {
        return [];
    }
    const root = FIELDS.root;
    const actions = Array.isArray(rule.do)
        ? rule.do
        : [rule.do].filter(action => action !== undefined);
    const doPath = FieldPath(root, FIELDS.do);
    return [
        ...unknownKeys(rule, RULE_FIELDS, root),
        ...whenGaps(rule.when, FieldPath(root, FIELDS.when), vocab),
        ...(rule.if === undefined
            ? []
            : conditionGaps(rule.if, FieldPath(root, FIELDS.if))),
        ...limitGaps(rule),
        ...oddsGaps(rule.odds),
        ...actions.flatMap((action, index) => actionGaps(action, IndexPath(doPath, index), vocab)),
    ];
}
