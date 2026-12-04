// Resolves `extends` chains for the dock's pane families and layouts: a base first, then its
// changes. Plain objects merge deeply; arrays and scalars replace.
const EXTENDS_KEY = 'extends';
const NOTE_KEY = '$note';
const DROPPED_KEYS = Object.freeze(
    [
        EXTENDS_KEY,
        NOTE_KEY,
    ],
);
const FAMILY_KEY = 'family';
const ID_KEY = 'id';

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasEntry(entries, key)
{
    return isPlainObject(entries) && Object.hasOwn(entries, key) && isPlainObject(entries[key]);
}

function mergeValue(existing, value)
{
    if (!isPlainObject(value))
    {
        return structuredClone(value);
    }
    return mergeEntry(isPlainObject(existing) ? existing : {}, value);
}

function mergeEntry(base, changes)
{
    const merged = { ...base };
    for (const [name, value] of Object.entries(changes))
    {
        if (!DROPPED_KEYS.includes(name))
        {
            merged[name] = mergeValue(merged[name], value);
        }
    }
    return merged;
}

// Entries from the base down to `key`; throws on an unknown entry or a cycle.
function inheritanceChain(entries, key)
{
    const chain = [];
    const seen = new Set();
    let currentKey = key;
    let requestedBy = null;
    while (currentKey !== undefined)
    {
        if (seen.has(currentKey))
        {
            throw new Error(`Dock config: "${currentKey}" extends itself through a cycle`);
        }
        if (!hasEntry(entries, currentKey))
        {
            const owner = requestedBy === null
                ? 'requested'
                : `extended by "${requestedBy}"`;
            throw new Error(`Dock config: unknown entry "${currentKey}" (${owner})`);
        }
        seen.add(currentKey);
        chain.unshift(entries[currentKey]);
        requestedBy = currentKey;
        currentKey = entries[currentKey][EXTENDS_KEY];
    }
    return chain;
}

// The entry at `key` merged with everything it extends, without `extends` and `$note`.
export function ResolveExtends(entries, key)
{
    const chain = inheritanceChain(entries, key);
    return chain.reduce(mergeEntry, {});
}

// A pane's settings: its family chain, then the pane's own entry, plus its id.
export function ResolvePane(registry, paneId)
{
    if (!hasEntry(registry.panes, paneId))
    {
        throw new Error(`Dock config: unknown pane "${paneId}"`);
    }
    const entry = registry.panes[paneId];
    const family = ResolveExtends(registry.families, entry[FAMILY_KEY]);
    return {
        ...mergeEntry(family, entry),
        [ID_KEY]: paneId,
    };
}
