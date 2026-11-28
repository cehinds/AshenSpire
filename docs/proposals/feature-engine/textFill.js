// Shared {token} filling, used by tooltips, plain-word rules and Studio messages.
const TOKEN_PATTERN = /\{([a-zA-Z0-9_.]+)\}/g;
const WHOLE_TOKEN_PATTERN = /^\{([a-zA-Z0-9_.]+)\}$/;

export function ReadPath(source, path)
{
    return path.split('.').reduce((value, key) => value?.[key], source);
}

export function FillText(text, source)
{
    return text.replace(TOKEN_PATTERN, (match, path) => ReadPath(source, path) ?? match);
}

export function WholeToken(value)
{
    const match = typeof value === 'string'
        ? value.match(WHOLE_TOKEN_PATTERN)
        : null;
    return match
        ? match[1]
        : null;
}

export function ResolveValue(value, source)
{
    const path = WholeToken(value);
    return path
        ? ReadPath(source, path)
        : value;
}
