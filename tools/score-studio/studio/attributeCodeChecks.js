// The checks Apply runs on a section's JSON before it writes it. Each returns null when the value
// is fine, or the message to show inline; none of them changes the value.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import { SystemsText } from './kit/systemsText.js';
import { SanitizedId } from './attributeListModel.js';

const DEFAULTS = systemsConfig.attributeDefaults;
const CHECKS = DEFAULTS.codeChecks;
const CODES = CHECKS.codes;
const TOKENS = CHECKS.tokens;
const BOUNDS = DEFAULTS.inputBounds;
const FIRST_INDEX = 0;
const NOT_FOUND = -1;
const NO_TEXT = '';
const TEXT_TYPE = typeof NO_TEXT;
const OBJECT_TYPE = typeof {};

function isObject(value)
{
    return value !== null && typeof value === OBJECT_TYPE && !Array.isArray(value);
}

function message(code, tokens)
{
    return SystemsText([CHECKS.textPath, code].join(CHECKS.pathJoin), tokens);
}

function pathText(path)
{
    return path.join(CHECKS.pathJoin);
}

function inRange(value, min, max)
{
    return Number.isFinite(value) && value >= min && value <= max;
}

function badNumber(path, min, max)
{
    return message(CODES.badNumber, {
        [TOKENS.path]: pathText(path),
        [TOKENS.min]: min,
        [TOKENS.max]: max,
    });
}

function notNumber(path)
{
    return message(CODES.notNumber, { [TOKENS.path]: pathText(path) });
}

function badChoice(path, options)
{
    return message(CODES.badChoice, {
        [TOKENS.path]: pathText(path),
        [TOKENS.options]: options.join(CHECKS.optionJoin),
    });
}

function checkTextFields(entry, path)
{
    const missing = CHECKS.textFields.find(key => (
        typeof entry[key] !== TEXT_TYPE || entry[key].trim() === NO_TEXT
    ));
    return missing === undefined
        ? null
        : message(CODES.badText, { [TOKENS.path]: pathText([...path, missing]) });
}

function checkNumberFields(entry, path)
{
    for (const field of CHECKS.numberFields)
    {
        const value = entry[field.key];
        const min = BOUNDS[field.minKey];
        const max = BOUNDS[field.maxKey];
        if (value !== undefined && !inRange(value, min, max))
        {
            return badNumber([...path, field.key], min, max);
        }
    }
    return null;
}

function checkIdText(id, path)
{
    return typeof id === TEXT_TYPE && id !== NO_TEXT && SanitizedId(id) === id
        ? null
        : message(CODES.badId, {
            [TOKENS.path]: pathText([...path, CHECKS.idKey]),
            [TOKENS.detail]: String(id),
        });
}

/** One attribute's fields: id text, label texts and the starting value's range. */
function checkAttributeFields(entry, path)
{
    if (!isObject(entry))
    {
        return message(CODES.notObject, { [TOKENS.path]: pathText(path) });
    }
    return checkIdText(entry[CHECKS.idKey], path)
        ?? checkTextFields(entry, path)
        ?? checkNumberFields(entry, path);
}

/** The Attributes list: a list of attributes with unique ids, at least `minCount` of them. */
export function CheckAttributeList(value, {
    path,
    minCount,
})
{
    if (!Array.isArray(value))
    {
        return message(CODES.notArray, { [TOKENS.path]: pathText(path) });
    }
    if (value.length < minCount)
    {
        return message(CODES.tooFew, { [TOKENS.count]: minCount });
    }
    const seen = new Set();
    for (const [index, entry] of value.entries())
    {
        const entryPath = [...path, index];
        const problem = checkAttributeFields(entry, entryPath);
        if (problem)
        {
            return problem;
        }
        const id = entry[CHECKS.idKey];
        if (seen.has(id))
        {
            return message(CODES.dupId, {
                [TOKENS.path]: pathText([...entryPath, CHECKS.idKey]),
                [TOKENS.detail]: id,
            });
        }
        seen.add(id);
    }
    return null;
}

/** One attribute: the same fields, and an id that stays the one it has. */
export function CheckAttribute(value, {
    path,
    currentId,
})
{
    const problem = checkAttributeFields(value, path);
    if (problem)
    {
        return problem;
    }
    return value[CHECKS.idKey] === currentId
        ? null
        : message(CODES.idChanged, { [TOKENS.path]: pathText([...path, CHECKS.idKey]) });
}

function checkRuleRow(row, path, context)
{
    const numericKeys = [...CHECKS.numericRuleKeys, ...context.attributeIds];
    const badKey = Object.keys(row).find(key => (
        numericKeys.includes(key) && !Number.isFinite(row[key])
    ));
    if (badKey !== undefined)
    {
        return notNumber([...path, badKey]);
    }
    const rounding = row[CHECKS.roundingKey];
    return rounding === undefined || context.roundingModes.includes(rounding)
        ? null
        : badChoice([...path, CHECKS.roundingKey], context.roundingModes);
}

/** The formula rules: stat id to row; weights, base, min and max are numbers; rounding a mode. */
export function CheckFormulaRules(value, {
    path,
    attributeIds,
    roundingModes,
})
{
    if (!isObject(value))
    {
        return message(CODES.notObject, { [TOKENS.path]: pathText(path) });
    }
    for (const [statId, row] of Object.entries(value))
    {
        const rowPath = [...path, statId];
        if (!isObject(row))
        {
            return message(CODES.notObject, { [TOKENS.path]: pathText(rowPath) });
        }
        const problem = checkRuleRow(row, rowPath, {
            attributeIds,
            roundingModes,
        });
        if (problem)
        {
            return problem;
        }
    }
    return null;
}

function checkTriggerDo(actions, path, ops)
{
    const keys = CHECKS.ruleKeys;
    if (!Array.isArray(actions) || actions.length === FIRST_INDEX)
    {
        return message(CODES.emptyList, { [TOKENS.path]: pathText(path) });
    }
    const badIndex = actions.findIndex(action => (
        !isObject(action) || !ops.includes(action[keys.op])
    ));
    return badIndex === NOT_FOUND
        ? null
        : badChoice([...path, badIndex, keys.op], ops);
}

/** The triggered rules: unique ids, a known event in `when`, and known ops in `do`. */
export function CheckTriggerRules(value, {
    path,
    events,
    ops,
})
{
    const keys = CHECKS.ruleKeys;
    if (!Array.isArray(value))
    {
        return message(CODES.notArray, { [TOKENS.path]: pathText(path) });
    }
    const seen = new Set();
    for (const [index, rule] of value.entries())
    {
        const rulePath = [...path, index];
        if (!isObject(rule))
        {
            return message(CODES.notObject, { [TOKENS.path]: pathText(rulePath) });
        }
        const id = rule[keys.id];
        if (typeof id !== TEXT_TYPE || id === NO_TEXT || seen.has(id))
        {
            return message(CODES.dupId, {
                [TOKENS.path]: pathText([...rulePath, keys.id]),
                [TOKENS.detail]: String(id),
            });
        }
        seen.add(id);
        if (!events.includes(rule[keys.when]))
        {
            return badChoice([...rulePath, keys.when], events);
        }
        const problem = checkTriggerDo(rule[keys.do], [...rulePath, keys.do], ops);
        if (problem)
        {
            return problem;
        }
    }
    return null;
}

/** The calculator: a known class, a level in range, and an in-range value per attribute. */
export function CheckCalculator(value, {
    path,
    classIds,
    attributeIds,
})
{
    const keys = CHECKS.calcKeys;
    if (!isObject(value))
    {
        return message(CODES.notObject, { [TOKENS.path]: pathText(path) });
    }
    if (!classIds.includes(value[keys.class]))
    {
        return badChoice([...path, keys.class], classIds);
    }
    if (!inRange(value[keys.level], BOUNDS.calcLevelMin, BOUNDS.calcLevelMax))
    {
        return badNumber([...path, keys.level], BOUNDS.calcLevelMin, BOUNDS.calcLevelMax);
    }
    const values = value[keys.attributes];
    if (!isObject(values))
    {
        return message(CODES.notObject, { [TOKENS.path]: pathText([...path, keys.attributes]) });
    }
    const bad = Object.entries(values).find(([id, amount]) => (
        !attributeIds.includes(id)
        || !inRange(amount, BOUNDS.calcAttrMin, BOUNDS.calcAttrMax)
    ));
    return bad === undefined
        ? null
        : badNumber(
            [...path, keys.attributes, bad[FIRST_INDEX]],
            BOUNDS.calcAttrMin,
            BOUNDS.calcAttrMax,
        );
}

/** The Governs weights: stat id to a number, every stat one the rules have. */
export function CheckGoverned(value, {
    path,
    statIds,
})
{
    if (!isObject(value))
    {
        return message(CODES.notObject, { [TOKENS.path]: pathText(path) });
    }
    const unknown = Object.keys(value).find(statId => !statIds.includes(statId));
    if (unknown !== undefined)
    {
        return badChoice([...path, unknown], statIds);
    }
    const bad = Object.keys(value).find(statId => !Number.isFinite(value[statId]));
    return bad === undefined
        ? null
        : notNumber([...path, bad]);
}
