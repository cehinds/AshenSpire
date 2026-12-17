// Whether one field of a templated entry is its own value or inherited, and the Override switch.
// Override copies the inherited value into the entry; un-override removes it so it inherits again.
import { CloneJson, GetFieldValue, SetFieldValue } from './fieldPaths.js';

const PATH_SEPARATOR = '.';

function isEmptyObject(value)
{
    return Boolean(value) && typeof value === 'object' && Object.keys(value).length === 0;
}

// Drops objects an un-override left empty, so the entry holds only what it really sets.
function pruneEmptyParents(entryValue, path)
{
    const parts = String(path).split(PATH_SEPARATOR);
    for (let depth = parts.length - 1; depth > 0; depth -= 1)
    {
        const parentPath = parts.slice(0, depth).join(PATH_SEPARATOR);
        if (!isEmptyObject(GetFieldValue(entryValue, parentPath)))
        {
            return;
        }
        SetFieldValue(entryValue, parentPath, undefined);
    }
}

// { own, value, canOverride }: `value` is what the form shows, a copy when it is inherited.
export function InheritedFieldState(entryValue, inherited, path)
{
    const ownValue = GetFieldValue(entryValue, path);
    if (ownValue !== undefined)
    {
        return {
            own: true,
            value: ownValue,
            canOverride: true,
        };
    }
    const inheritedValue = GetFieldValue(inherited, path);
    return {
        own: false,
        value: CloneJson(inheritedValue),
        canOverride: inheritedValue !== undefined,
    };
}

// Ticked: the entry gets its own copy of the inherited value. Unticked: its own value goes.
export function SetOverride(entryValue, inherited, path, overridden)
{
    if (overridden)
    {
        SetFieldValue(entryValue, path, CloneJson(GetFieldValue(inherited, path)));
        return entryValue;
    }
    SetFieldValue(entryValue, path, undefined);
    pruneEmptyParents(entryValue, path);
    return entryValue;
}
