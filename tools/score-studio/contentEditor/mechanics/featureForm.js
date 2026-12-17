// What the Mechanics field types draw, worked out from the feature entry and the feature JSON:
// value and part lines, event and method choices, and one input per method setting.
import { GetFieldValue } from '../fieldPaths.js';

const PATH_SEPARATOR = '.';
const SELECT_TYPE = 'select';
const BOOLEAN_TYPE = 'boolean';
const NUMBER_TYPE = 'number';
const TEXT_TYPE = 'text';
const LIST_TYPE = 'list';
const BLANK_KEY = 'blankIs';
export const BLANK_VALUE = '';
const SCALAR_TYPES = Object.freeze([
    NUMBER_TYPE,
    TEXT_TYPE,
    BOOLEAN_TYPE,
]);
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

// The input a part line needs: a list for a stored list, a select for listed options, the type its
// field names (a null cap stays a number box), else one matching the stored value.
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
    return SCALAR_TYPES.includes(spec?.type)
        ? spec.type
        : scalarType(value);
}

// The `blankIs` a field names, as a spread: an emptied input saves that value instead of text.
export function BlankValue(spec)
{
    return Object.hasOwn(spec ?? {}, BLANK_KEY)
        ? { [BLANK_KEY]: spec[BLANK_KEY] }
        : {};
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
                ...BlankValue(specs[path]),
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

// A setting is a type word ("number") or a spec ({ type, label, hint, min, max, default }).
function paramSpec(param)
{
    return isPlainObject(param)
        ? param
        : { type: param };
}

// The words and limits a setting's spec gives its input; a missing one leaves the input's own.
function specWords(spec)
{
    const { hint, min, max } = spec;
    return Object.fromEntries(
        Object.entries({ hint, min, max }).filter(([, value]) => value !== undefined),
    );
}

// A setting whose default is the empty string is optional: blank means leave it out.
function isOptionalSpec(spec)
{
    return spec.default === BLANK_VALUE;
}

// One input per setting of a step's method, typed by `paramInputs[<param type>]` in config.
// `byParam` names an input for one setting as `<method>.<setting>`; it wins over the type's.
export function ParamInputs(
    method,
    paramInputs,
    defaultInput,
    { byParam, methodId } = {},
)
{
    const params = isPlainObject(method?.params)
        ? method.params
        : {};
    return Object.entries(params).map(([name, param]) =>
    {
        const spec = paramSpec(param);
        const named = byParam?.[[methodId, name].join(PATH_SEPARATOR)];
        return {
            name,
            optional: isOptionalSpec(spec),
            field: {
                ...(named || paramInputs?.[spec.type] || defaultInput),
                ...specWords(spec),
                path: name,
                label: spec.label ?? name,
            },
        };
    });
}

// A step for `methodId`, keeping the settings the new method still has; a setting with a
// `default` that the old step lacks starts at it. `methodKey` is the key that names the method.
export function StepFor(
    methodId,
    method,
    oldStep,
    methodKey = METHOD_KEY,
)
{
    const step = {
        [methodKey]: methodId,
    };
    for (const [name, param] of Object.entries(method?.params || {}))
    {
        const { default: fallback } = paramSpec(param);
        if (oldStep?.[name] !== undefined)
        {
            step[name] = oldStep[name];
        }
        else if (fallback !== undefined && !isOptionalSpec(paramSpec(param)))
        {
            step[name] = structuredClone(fallback);
        }
    }
    return step;
}
