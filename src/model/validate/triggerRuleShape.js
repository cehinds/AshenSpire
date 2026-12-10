// src/model/validate/triggerRuleShape.js — the shape of an attribute's triggered rule: v1 (one
// when, one flat if, a limit object, one odds) and v2 (any-of whens, nested ifs, limits and odds
// lists, several dos). Field sets, messages and closed sets live in config.
import { attributeTriggersConfig } from '../../content/generated/attributeTriggersConfig.js';
import { triggerRuleShapeConfig } from '../../content/generated/triggerRuleShapeConfig.js';
import { AttributeTriggerEvents } from '../attributeTriggerEvents.js';
import { COMBAT_OPCODES } from '../schemas.js';
import { ValidateTriggerEffect, validatePredicate } from './effectGrammar.js';
import { describe, isPlainObject } from './shared.js';
import { FieldPath as fieldPath, IndexPath as indexPath } from '../triggerRulePaths.js';

const {
    structureWord: STRUCTURE,
    fieldNames: FIELD_NAMES,
    types: TYPES,
    ruleFields: RULE_FIELDS,
    conditionFields: CONDITION_FIELDS,
    actionFields: ACTION_FIELDS,
    legacyLimitFields: LEGACY_LIMIT_FIELDS,
    limitFields: LIMIT_FIELDS,
    requiredLimitFields: REQUIRED_LIMIT_FIELDS,
    requiredActionFields: REQUIRED_ACTION_FIELDS,
    refusedOps: { ops: REFUSED_OPS },
    oddsFields: ODDS_FIELDS,
    listSeparator: LIST_SEPARATOR,
    messages: MESSAGES,
} = triggerRuleShapeConfig;
const {
    events: EVENTS,
    eventAliases: EVENT_ALIASES,
    ops: OPS,
    opAliases: OP_ALIASES,
    combinators: COMBINATORS,
    predicateKey: { key: PREDICATE_KEY },
    limits: LIMITS,
    percentScale: PERCENT_SCALE,
    numbers: NUMS,
} = attributeTriggersConfig;

const EVENT_NAMES = [...AttributeTriggerEvents(), ...Object.keys(EVENT_ALIASES)];
const LEGACY_OP_NAMES = [...OPS, ...Object.keys(OP_ALIASES)];
const EFFECT_OPS = COMBAT_OPCODES.filter(op => !REFUSED_OPS.includes(op));
const OP_NAMES = [...new Set([...LEGACY_OP_NAMES, ...EFFECT_OPS])];
const PER_NAMES = Object.keys(LIMITS.counters);

function msg(template, tokens = {})
{
    return template.replace(/\{(\w+)\}/g, (match, name) => (
        Object.hasOwn(tokens, name)
            ? String(tokens[name])
            : match
    ));
}

function listOf(names)
{
    return names.join(LIST_SEPARATOR);
}

function isNumber(value)
{
    return typeof value === TYPES.number && Number.isFinite(value);
}

function typesOf(type)
{
    return Array.isArray(type)
        ? type
        : [type];
}

// Unknown keys and wrong value types for the fields that name a plain type.
function checkFields(value, fieldTypes, path, err)
{
    for (const [field, fieldValue] of Object.entries(value))
    {
        const type = fieldTypes[field];
        if (type === undefined)
        {
            err(fieldPath(path, field), msg(MESSAGES.unknownField, {
                field,
                allowed: listOf(Object.keys(fieldTypes)),
            }));
            continue;
        }
        const wrong = type !== STRUCTURE && !typesOf(type).includes(typeof fieldValue);
        if (wrong)
        {
            err(fieldPath(path, field), msg(MESSAGES.wrongType, {
                field,
                type: listOf(typesOf(type)),
                got: describe(fieldValue),
            }));
        }
    }
}

function checkRequired(value, fields, path, err)
{
    for (const field of fields.filter(name => value[name] === undefined))
    {
        err(fieldPath(path, field), msg(MESSAGES.missingField, { field }));
    }
}

function checkObject(value, path, err)
{
    if (isPlainObject(value))
    {
        return true;
    }
    err(path, msg(MESSAGES.expectedObject, { got: describe(value) }));
    return false;
}

function checkEventName(name, path, err)
{
    if (typeof name !== TYPES.string || !EVENT_NAMES.includes(name))
    {
        err(path, msg(MESSAGES.unknownEvent, {
            event: name,
            allowed: listOf(EVENT_NAMES),
        }));
    }
}

function validateWhen(when, path, err)
{
    if (typeof when === TYPES.string)
    {
        checkEventName(when, path, err);
        return;
    }
    const names = isPlainObject(when)
        ? when[COMBINATORS.any]
        : null;
    const isAnyOf = Array.isArray(names) && Object.keys(when).length === 1;
    if (!isAnyOf)
    {
        err(path, msg(MESSAGES.whenShape, { got: describe(when) }));
        return;
    }
    const namesPath = fieldPath(path, COMBINATORS.any);
    names.forEach((name, index) => checkEventName(name, indexPath(namesPath, index), err));
}

function validateNested(node, path, vctx)
{
    const { err } = vctx;
    if (!checkObject(node, path, err))
    {
        return;
    }
    if (typeof node[PREDICATE_KEY] === TYPES.string)
    {
        validatePredicate(node, path, vctx);
        return;
    }
    const nesting = [COMBINATORS.all, COMBINATORS.any];
    const leaf = {};
    for (const [key, part] of Object.entries(node))
    {
        const partPath = fieldPath(path, key);
        if (nesting.includes(key))
        {
            validateParts(part, partPath, vctx);
        }
        else if (key === COMBINATORS.not)
        {
            validateNested(part, partPath, vctx);
        }
        else
        {
            leaf[key] = part;
        }
    }
    checkFields(leaf, CONDITION_FIELDS, path, err);
}

function validateParts(parts, path, vctx)
{
    const { err } = vctx;
    if (!Array.isArray(parts))
    {
        err(path, msg(MESSAGES.expectedList, { got: describe(parts) }));
        return;
    }
    parts.forEach((part, index) => validateNested(part, indexPath(path, index), vctx));
}

function validateLegacyLimit(limit, path, err)
{
    if (checkObject(limit, path, err))
    {
        checkFields(limit, LEGACY_LIMIT_FIELDS, path, err);
    }
}

function validateLimitEntry(entry, path, err)
{
    if (!checkObject(entry, path, err))
    {
        return;
    }
    checkFields(entry, LIMIT_FIELDS, path, err);
    checkRequired(entry, REQUIRED_LIMIT_FIELDS, path, err);
    if (typeof entry.per === TYPES.string && !PER_NAMES.includes(entry.per))
    {
        err(fieldPath(path, FIELD_NAMES.limitPer), msg(MESSAGES.unknownPer, {
            per: entry.per,
            allowed: listOf(PER_NAMES),
        }));
    }
    const hasBadMax = typeof entry.max === TYPES.number
        && !(Number.isInteger(entry.max) && entry.max > NUMS.zero);
    if (hasBadMax)
    {
        err(fieldPath(path, FIELD_NAMES.limitMax), msg(MESSAGES.badMax, { got: entry.max }));
    }
}

function validateLimits(limits, path, err)
{
    if (!Array.isArray(limits))
    {
        err(path, msg(MESSAGES.expectedList, { got: describe(limits) }));
        return;
    }
    limits.forEach((entry, index) => validateLimitEntry(entry, indexPath(path, index), err));
}

function isChance(value)
{
    return isNumber(value) && value >= NUMS.zero && value <= PERCENT_SCALE;
}

function validateOddsEntry(entry, path, err)
{
    if (isPlainObject(entry))
    {
        checkFields(entry, ODDS_FIELDS, path, err);
        const chances = Object.keys(ODDS_FIELDS)
            .map(field => entry[field])
            .filter(value => value !== undefined);
        if (chances.length === NUMS.zero)
        {
            err(path, msg(MESSAGES.badOdds, { got: describe(entry) }));
        }
        chances.filter(value => !isChance(value))
            .forEach(value => err(path, msg(MESSAGES.badPct, { got: describe(value) })));
        return;
    }
    if (!isChance(entry))
    {
        err(path, msg(MESSAGES.badOdds, { got: describe(entry) }));
    }
}

function validateOdds(odds, path, err)
{
    if (!Array.isArray(odds))
    {
        validateOddsEntry(odds, path, err);
        return;
    }
    odds.forEach((entry, index) => validateOddsEntry(entry, indexPath(path, index), err));
}

// An action is a raw effect of the game's grammar unless it is an old amount-form action: one
// of the attribute ops using only the amount-form fields.
function isRawEffect(action)
{
    const isEffectOp = EFFECT_OPS.includes(action.op);
    const isLegacyOp = LEGACY_OP_NAMES.includes(action.op);
    const hasEffectField = Object.keys(action).some(field => !Object.hasOwn(ACTION_FIELDS, field));
    return isEffectOp && (!isLegacyOp || hasEffectField);
}

function validateLegacyAction(action, path, err)
{
    checkFields(action, ACTION_FIELDS, path, err);
    if (action.op === undefined)
    {
        err(path, msg(MESSAGES.missingOp));
    }
    else if (typeof action.op === TYPES.string && !OP_NAMES.includes(action.op))
    {
        err(fieldPath(path, FIELD_NAMES.actionOp), msg(MESSAGES.unknownOp, {
            op: action.op,
            allowed: listOf(OP_NAMES),
        }));
    }
    const needed = REQUIRED_ACTION_FIELDS[action.op];
    if (needed && !action[needed])
    {
        err(fieldPath(path, needed), msg(MESSAGES.missingField, { field: needed }));
    }
}

function validateAction(action, path, vctx)
{
    if (!checkObject(action, path, vctx.err))
    {
        return;
    }
    if (isRawEffect(action))
    {
        ValidateTriggerEffect(action, path, vctx);
        return;
    }
    validateLegacyAction(action, path, vctx.err);
}

function validateActions(actions, path, vctx)
{
    const list = Array.isArray(actions)
        ? actions
        : [actions];
    list.forEach((action, index) => validateAction(action, indexPath(path, index), vctx));
}

// Most checks need only `err`; the ones for ifs and dos need the whole context.
function withErr(check)
{
    return (value, path, vctx) => check(value, path, vctx.err);
}

const STRUCTURE_CHECKS = {
    when: withErr(validateWhen),
    if: validateNested,
    limit: withErr(validateLegacyLimit),
    limits: withErr(validateLimits),
    odds: withErr(validateOdds),
    do: validateActions,
};

/** Reports every way a triggered rule breaks the shape through vctx.err(path, message). */
export function ValidateTriggerRule(rule, path, vctx)
{
    const { err } = vctx;
    if (!checkObject(rule, path, err))
    {
        return;
    }
    checkFields(rule, RULE_FIELDS, path, err);
    for (const [field, check] of Object.entries(STRUCTURE_CHECKS))
    {
        if (rule[field] !== undefined)
        {
            check(rule[field], fieldPath(path, field), vctx);
        }
    }
}
