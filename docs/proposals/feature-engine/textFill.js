// Shared {token} filling, used by tooltips, plain-word rules and Studio messages.
const TOKEN_PATTERN = /\{([a-zA-Z0-9_.]+)\}/g;
const WHOLE_TOKEN_PATTERN = /^\{([a-zA-Z0-9_.]+)\}$/;

/** Reads a dotted path such as "values.perStack" from an object. */
export function ReadPath(source, path)
{
    return path.split('.').reduce((value, key) => value?.[key], source);
}

/** Fills every {path} in `text` from `source`; unknown tokens stay as written. */
export function FillText(text, source)
{
    return text.replace(TOKEN_PATTERN, (match, path) => ReadPath(source, path) ?? match);
}

/** The path inside a value that is exactly one token, such as "{values.perStack}", else null. */
export function WholeToken(value)
{
    const match = typeof value === 'string'
        ? value.match(WHOLE_TOKEN_PATTERN)
        : null;
    return match
        ? match[1]
        : null;
}

/** A step argument as a real value: a whole token reads from `source`, anything else is kept. */
export function ResolveValue(value, source)
{
    const path = WholeToken(value);
    return path
        ? ReadPath(source, path)
        : value;
}
