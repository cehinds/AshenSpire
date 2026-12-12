// Reads and writes one field of a content entry by its dot path, keeping key order.
// GetFieldValue is the shared dot-path reader; an empty path is the entry itself.
import { LookUpPath, ValueAtPath } from '../../../src/model/valuePath.js';

export { ValueAtPath as GetFieldValue } from '../../../src/model/valuePath.js';

const PATH_SEPARATOR = '.';
const NUMBER_FIELD = 'number';

function pathParts(path)
{
    return path
        ? String(path).split(PATH_SEPARATOR)
        : [];
}

function isContainer(value)
{
    return value !== null && typeof value === 'object';
}

/** Sets `path` in place; an existing key keeps its position and undefined removes the key. */
export function SetFieldValue(
    entry,
    path,
    value,
)
{
    const parts = pathParts(path);
    if (parts.length === 0)
    {
        throw new Error('SetFieldValue needs a path; replace the whole entry instead.');
    }
    const lastKey = parts.pop();
    let parent = entry;
    for (const key of parts)
    {
        if (!isContainer(parent[key]))
        {
            if (value === undefined)
            {
                return entry;
            }
            parent[key] = {};
        }
        parent = parent[key];
    }
    if (value === undefined)
    {
        delete parent[lastKey];
        return entry;
    }
    parent[lastKey] = value;
    return entry;
}

/** The entry's value for editing: an entry the file lacks is created as an empty object. */
export function EnsuredEntryValue(entry)
{
    const held = entry.Read();
    if (isContainer(held))
    {
        return held;
    }
    entry.Write({});
    return entry.Read();
}

/** Every path a field writes: its own path, then each `alsoWrites` mirror. */
export function FieldWritePaths(field)
{
    const mirrorPaths = field.alsoWrites || [];
    return [
        field.path,
        ...mirrorPaths,
    ];
}

/** The value a field shows: its own path's, else the first `alsoWrites` mirror that holds one. */
export function FieldShownValue(entry, field)
{
    if (field.mixed)
    {
        return undefined;
    }
    const held = FieldWritePaths(field)
        .map((path) => LookUpPath(entry, path))
        .find((lookUp) => lookUp.found);
    return held?.value;
}

/** Sets the field's `path` and every path in its `alsoWrites`, so paired keys stay equal. */
export function SetFieldWithMirrors(
    entry,
    field,
    value,
)
{
    FieldWritePaths(field).forEach((path) =>
    {
        SetFieldValue(
            entry,
            path,
            value,
        );
    });
    return entry;
}

/** What an input's text means for a field: a number, text, or undefined when left empty. */
export function ParseFieldInput(fieldType, text)
{
    const trimmed = String(text ?? '').trim();
    if (trimmed === '')
    {
        return undefined;
    }
    if (fieldType !== NUMBER_FIELD)
    {
        return String(text);
    }
    const number = Number(trimmed);
    return Number.isFinite(number)
        ? number
        : undefined;
}

/** The text an input shows for a stored value. */
export function FormatFieldInput(value)
{
    return value === undefined || value === null
        ? ''
        : String(value);
}

/** A deep copy of plain JSON data. */
export function CloneJson(value)
{
    return value === undefined
        ? undefined
        : JSON.parse(JSON.stringify(value));
}

// True when `path` holds a value in `value`; undefined and null both count as unset.
export function IsPathSet(value, path)
{
    const found = ValueAtPath(value, path);
    return found !== undefined && found !== null;
}

// `showWhen` is { path, equals }, or { path, in: [values] }: the field shows while that path holds
// the value (or one of them). A path with no value counts as `equals` an empty text.
function ShowWhenMet(showWhen, entryValue)
{
    const held = ValueAtPath(entryValue, showWhen.path) ?? '';
    const wanted = showWhen.in ?? [showWhen.equals];

    return wanted.includes(held);
}

// `hiddenWhen` and `shownWhen` name a path: the field shows only while it is unset, or set.
export function FieldShown(field, entryValue)
{
    const isSet = (path) => IsPathSet(entryValue, path);
    if (field.hiddenWhen && isSet(field.hiddenWhen))
    {
        return false;
    }
    if (field.showWhen && !ShowWhenMet(field.showWhen, entryValue))
    {
        return false;
    }
    return !field.shownWhen || isSet(field.shownWhen);
}
