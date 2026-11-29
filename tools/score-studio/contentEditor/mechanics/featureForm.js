// What the Mechanics field types draw, worked out from the feature entry and the feature JSON:
// value and part lines, event and method choices, and one input per method setting.
import { GetFieldValue } from '../fieldPaths.js';

const PATH_SEPARATOR = '.';
const SELECT_TYPE = 'select';
const BOOLEAN_TYPE = 'boolean';
const NUMBER_TYPE = 'number';
const TEXT_TYPE = 'text';
const LIST_TYPE = 'list';
export const METHOD_KEY = 'method';

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function specsOf(entryValue, specsPath)
{
    const specs = GetFieldValue(entryValue || {}, specsPath);
    return isPlainObject(specs)
        ? specs
        : {};
}

function line(path, relativePath, spec)
{
    return {
        path,
        relativePath,
        label: spec?.label || path,
        hint: spec?.hint || path,
    };
}

function scalarType(value)
{
    if (typeof value === 'boolean')
    {
        return BOOLEAN_TYPE;
    }
    return typeof value === 'number'
        ? NUMBER_TYPE
        : TEXT_TYPE;
}

// A list part's item input: a select for listed options, else one matching its first item.
export function PartItemType(spec, value)
{
    if (Array.isArray(spec?.options))
    {
        return SELECT_TYPE;
    }
    const first = Array.isArray(value)
        ? value[0]
        : undefined;
    return first === undefined
        ? TEXT_TYPE
        : scalarType(first);
}

// The input a part line needs: a list for a stored list, a select for listed options, else one
// matching the stored value.
export function PartInputType(spec, value)
{
    if (Array.isArray(value))
    {
        return LIST_TYPE;
    }
    if (Array.isArray(spec?.options))
    {
        return SELECT_TYPE;
    }
    return scalarType(value);
}

// False when an edit would write a non-list over a stored list.
export function KeepsShape(stored, edited)
{
    return !Array.isArray(stored) || Array.isArray(edited);
}

// One line per key of the entry's `values`, named by its `fields["values.<key>"]` words.
export function ValueLines(entryValue, valuesPath, specsPath)
{
    const values = GetFieldValue(entryValue || {}, valuesPath);
    if (!isPlainObject(values))
    {
        return [];
    }
    const specs = specsOf(entryValue, specsPath);
    return Object.keys(values).map((key) =>
    {
        const path = `${valuesPath}${PATH_SEPARATOR}${key}`;
        return {
            ...line(path, key, specs[path]),
            type: NUMBER_TYPE,
            value: values[key],
        };
    });
}

// One line per `fields` path under `partsPath`, with the input its stored value needs.
export function PartLines(entryValue, partsPath, specsPath)
{
    const specs = specsOf(entryValue, specsPath);
    const start = `${partsPath}${PATH_SEPARATOR}`;
    return Object.keys(specs)
        .filter((path) => path.startsWith(start))
        .map((path) =>
        {
            const value = GetFieldValue(entryValue, path);
            return {
                ...line(path, path.slice(start.length), specs[path]),
                type: PartInputType(specs[path], value),
                itemType: PartItemType(specs[path], value),
                options: specs[path].options,
                value,
            };
        });
}

// Dropdown choices from an object of ids: its words, or `labelKey` of each item.
export function Choices(container, labelKey = '')
{
    if (!isPlainObject(container))
    {
        return [];
    }
    return Object.entries(container)
        .filter(([, item]) => typeof item === 'string' || isPlainObject(item))
        .map(([value, item]) =>
        {
            const text = labelKey
                ? item?.[labelKey]
                : item;
            return {
                value,
                text: typeof text === 'string'
                    ? text
                    : value,
            };
        });
}

// One input per setting of a step's method, typed by `paramInputs[<param type>]` in config.
export function ParamInputs(method, paramInputs, defaultInput)
{
    const params = isPlainObject(method?.params)
        ? method.params
        : {};
    return Object.entries(params).map(([name, paramType]) =>
    {
        return {
            name,
            field: {
                ...(paramInputs?.[paramType] || defaultInput),
                path: name,
                label: name,
            },
        };
    });
}

// A step for `methodId`, keeping the settings the new method still has.
export function StepFor(methodId, method, oldStep)
{
    const step = {
        [METHOD_KEY]: methodId,
    };
    for (const name of Object.keys(method?.params || {}))
    {
        if (oldStep?.[name] !== undefined)
        {
            step[name] = oldStep[name];
        }
    }
    return step;
}
