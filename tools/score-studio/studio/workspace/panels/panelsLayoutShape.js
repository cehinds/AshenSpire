// Makes panels read from a file or storage match the shape of DefaultPanels(): each top-level
// field must be the same kind as its default, unknown fields are dropped and missing ones take
// the default. Fields the default leaves open have their rule in config/layouts.json. Pure.
import { DefaultPanels } from './panelsLayoutsModel.js';
import { HomeKinds } from './panelsQueries.js';
import {
    Axes,
    ClonePlain,
    DOCK_ZONES,
    LayoutConfig,
    ONE,
    SplitSides,
    ZERO,
} from './panelsShared.js';

const { library } = LayoutConfig;
const { panelsShape } = library;
const Kind = panelsShape.kinds;
const REJECTED = Object.freeze({ ok: false });

function accepted(value)
{
    return { ok: true, value };
}

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasSafeKeys(map)
{
    return Object.keys(map).every((key) => !library.unsafeKeys.includes(key));
}

// The value lists the model reads, taken from its own constants and config, never copied.
const ENUM_SOURCES = {
    homeKinds: Object.values(HomeKinds),
    splitAxes: [...new Set(Object.values(SplitSides).map((side) => side.axis))],
    axes: Object.values(Axes),
    dockZones: DOCK_ZONES,
};

const SCALAR_TESTS = {
    [Kind.stringList]: (value) => Array.isArray(value)
        && value.every((item) => typeof item === 'string'),
    [Kind.string]: (value) => typeof value === 'string',
    [Kind.number]: (value) => Number.isFinite(value),
    [Kind.boolean]: (value) => typeof value === 'boolean',
    [Kind.null]: (value) => value === null,
    [Kind.jsonObject]: (value) => isPlainObject(value) && hasSafeKeys(value),
};

function conformMap(value, itemRule)
{
    if (!isPlainObject(value) || !hasSafeKeys(value))
    {
        return REJECTED;
    }
    const entries = [];
    for (const [key, item] of Object.entries(value))
    {
        const result = conform(item, itemRule);
        if (!result.ok)
        {
            return REJECTED;
        }
        entries.push([key, result.value]);
    }
    return accepted(Object.fromEntries(entries));
}

function conformList(value, itemRule, minItems = ZERO)
{
    if (!Array.isArray(value) || value.length < minItems)
    {
        return REJECTED;
    }
    const items = value.map((item) => conform(item, itemRule));
    return items.every((item) => item.ok)
        ? accepted(items.map((item) => item.value))
        : REJECTED;
}

function isOptional(rule)
{
    return isPlainObject(rule) && Object.hasOwn(rule, Kind.optional);
}

function conformFields(value, fieldRules)
{
    if (!isPlainObject(value))
    {
        return REJECTED;
    }
    const entries = [];
    for (const [name, rule] of Object.entries(fieldRules))
    {
        if (!Object.hasOwn(value, name))
        {
            if (isOptional(rule))
            {
                continue;
            }
            return REJECTED;
        }
        const result = conform(value[name], isOptional(rule)
            ? rule[Kind.optional]
            : rule);
        if (!result.ok)
        {
            return REJECTED;
        }
        entries.push([name, result.value]);
    }
    return accepted(Object.fromEntries(entries));
}

function conformOneOf(value, rules)
{
    for (const rule of rules)
    {
        const result = conform(value, rule);
        if (result.ok)
        {
            return result;
        }
    }
    return REJECTED;
}

function conformEnum(value, sourceName)
{
    return ENUM_SOURCES[sourceName].includes(value)
        ? accepted(value)
        : REJECTED;
}

const COMPOUND_RULES = {
    [Kind.equals]: (value, expected) => (value === expected
        ? accepted(value)
        : REJECTED),
    [Kind.enumOf]: conformEnum,
    [Kind.mapOf]: conformMap,
    [Kind.listOf]: conformList,
    [Kind.nonEmptyListOf]: (value, itemRule) => conformList(value, itemRule, ONE),
    [Kind.fields]: conformFields,
    [Kind.oneOf]: conformOneOf,
    [Kind.ref]: (value, name) => conform(value, panelsShape.definitions[name]),
};

function conform(value, rule)
{
    if (typeof rule === 'string')
    {
        return SCALAR_TESTS[rule](value)
            ? accepted(ClonePlain(value))
            : REJECTED;
    }
    const [kind] = Object.keys(rule);
    return COMPOUND_RULES[kind](value, rule[kind]);
}

// The rule a default's own shape gives: a list is strings, a plain object has its fields.
function ruleOfDefault(template)
{
    if (Array.isArray(template))
    {
        return Kind.stringList;
    }
    if (isPlainObject(template))
    {
        const fields = Object.entries(template)
            .map(([name, item]) => [name, ruleOfDefault(item)]);
        return { [Kind.fields]: Object.fromEntries(fields) };
    }
    return typeof template;
}

// Fills the keys a value lacks from the default, so a partial object still has every field.
function withDefaults(value, template)
{
    if (!isPlainObject(value) || !isPlainObject(template))
    {
        return value;
    }
    const filled = { ...value };
    for (const [name, item] of Object.entries(template))
    {
        filled[name] = Object.hasOwn(value, name)
            ? withDefaults(value[name], item)
            : ClonePlain(item);
    }
    return filled;
}

function ruleFor(name, template)
{
    return Object.hasOwn(panelsShape.open, name)
        ? panelsShape.open[name]
        : ruleOfDefault(template);
}

function conformField(panels, name, template)
{
    if (!Object.hasOwn(panels, name))
    {
        return accepted(ClonePlain(template));
    }
    const isOpen = Object.hasOwn(panelsShape.open, name);
    const value = isOpen
        ? panels[name]
        : withDefaults(panels[name], template);
    return conform(value, ruleFor(name, template));
}

/**
 * The panels cleaned to the default's shape: one copy with only the default's top-level fields,
 * each the right kind. Returns null when any field has the wrong kind.
 */
export function ConformPanels(panels)
{
    if (!isPlainObject(panels))
    {
        return null;
    }
    const entries = [];
    for (const [name, template] of Object.entries(DefaultPanels()))
    {
        const result = conformField(panels, name, template);
        if (!result.ok)
        {
            return null;
        }
        entries.push([name, result.value]);
    }
    return Object.fromEntries(entries);
}
