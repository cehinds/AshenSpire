// Reads values out of the fight by dotted path and fills "{path}" templates, for the debugger's
// tips. Paths and templates are data; a path segment starting with $ is read from the scope.
const SEPARATOR = '.';
const VARIABLE_MARK = '$';
const TOKEN_PATTERN = /\{([^{}]+)\}/g;
const FIRST_GROUP = 1;
const NO_ITEMS = 0;
const PAIR_SEPARATOR = ', ';

function segmentOf(segment, scope)
{
    return segment.startsWith(VARIABLE_MARK)
        ? scope?.[segment.slice(VARIABLE_MARK.length)]
        : segment;
}

/** The value at `path` below `root`, or undefined when any step is missing. */
export function ValueAt(root, path, scope = null)
{
    let current = root;
    for (const raw of String(path).split(SEPARATOR))
    {
        if (current === null || current === undefined)
        {
            return undefined;
        }
        const segment = segmentOf(raw, scope ?? root);
        current = current[segment];
    }
    return current;
}

function isPlain(value)
{
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

/** The template with each {path} replaced, or null when a path has no plain value. */
export function FillValues(template, scope)
{
    let complete = true;
    const text = String(template).replace(TOKEN_PATTERN, (match, path) =>
    {
        const value = ValueAt(scope, path);
        if (!isPlain(value))
        {
            complete = false;
            return '';
        }
        return String(value);
    });
    return complete
        ? text
        : null;
}

/** "key x" for every key of an object, joined; null when it is empty or not an object. */
export function FillPairs(object, template)
{
    if (!object || typeof object !== 'object')
    {
        return null;
    }
    const lines = Object.entries(object)
        .map(([key, value]) => FillValues(template, {
            key,
            value,
            ...(value && typeof value === 'object'
                ? value
                : {}),
        }))
        .filter((line) => line !== null);
    return lines.length > NO_ITEMS
        ? lines.join(PAIR_SEPARATOR)
        : null;
}

/** The template filled once for each item of a list, joined; null when the list is empty. */
export function FillList(list, template)
{
    if (!Array.isArray(list))
    {
        return null;
    }
    const lines = list
        .map((item) => FillValues(template, item))
        .filter((line) => line !== null);
    return lines.length > NO_ITEMS
        ? lines.join(PAIR_SEPARATOR)
        : null;
}
