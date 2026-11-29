// Lets a JSON config keep a long section or list in its own file: `{ "$include": "path.json" }`.
// The caller's loader resolves each path; an included array is spliced into the array holding it.
const INCLUDE_KEY = '$include';

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isInclude(value)
{
    return isPlainObject(value) && typeof value[INCLUDE_KEY] === 'string';
}

function resolveObject(
    node,
    loadJson,
    seen,
)
{
    const entries = Object.entries(node).map(([key, value]) => [
        key,
        ResolveIncludes(
            value,
            loadJson,
            seen,
        ),
    ]);
    return Object.fromEntries(entries);
}

function includedValue(
    node,
    loadJson,
    seen,
)
{
    const path = node[INCLUDE_KEY];
    if (seen.includes(path))
    {
        throw new Error(`JSON include "${path}" includes itself.`);
    }
    const loaded = ResolveIncludes(
        loadJson(path),
        loadJson,
        [...seen, path],
    );
    const ownEntries = Object.entries(node).filter(([key]) => key !== INCLUDE_KEY);
    const own = resolveObject(
        Object.fromEntries(ownEntries),
        loadJson,
        seen,
    );
    if (!Array.isArray(loaded))
    {
        return {
            ...loaded,
            ...own,
        };
    }
    if (Object.keys(own).length)
    {
        throw new Error(`JSON include "${path}" is a list, so it cannot take keys of its own.`);
    }
    return loaded;
}

function resolveArray(
    items,
    loadJson,
    seen,
)
{
    return items.flatMap((item) =>
    {
        const resolved = ResolveIncludes(
            item,
            loadJson,
            seen,
        );
        const spliced = isInclude(item) && Array.isArray(resolved);
        return spliced
            ? resolved
            : [resolved];
    });
}

/** The value with every `$include` object replaced by its loaded file, own keys winning. */
export function ResolveIncludes(
    value,
    loadJson,
    seen = [],
)
{
    if (Array.isArray(value))
    {
        return resolveArray(
            value,
            loadJson,
            seen,
        );
    }
    if (isInclude(value))
    {
        return includedValue(
            value,
            loadJson,
            seen,
        );
    }
    return isPlainObject(value)
        ? resolveObject(
            value,
            loadJson,
            seen,
        )
        : value;
}

/** Every path an `$include` in the value names, outside the files it includes. */
export function IncludePaths(value)
{
    if (Array.isArray(value))
    {
        return value.flatMap(IncludePaths);
    }
    if (!isPlainObject(value))
    {
        return [];
    }
    const own = isInclude(value)
        ? [value[INCLUDE_KEY]]
        : [];
    return [
        ...own,
        ...Object.values(value).flatMap(IncludePaths),
    ];
}

/** ResolveIncludes for an async loader: fetches every included file first, nested ones too. */
export async function ResolveIncludesAsync(value, fetchJson)
{
    const loaded = new Map();
    let pending = [...new Set(IncludePaths(value))];
    while (pending.length)
    {
        const files = await Promise.all(pending.map(fetchJson));
        pending.forEach((path, index) => loaded.set(path, files[index]));
        const nested = files.flatMap(IncludePaths);
        pending = [...new Set(nested)].filter((path) => !loaded.has(path));
    }
    return ResolveIncludes(value, (path) => loaded.get(path));
}
