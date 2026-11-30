// Writes a JSON document back in its file's own layout so a save changes only the edited entries.
import { TopLevelItems } from './jsonScan.js';

const NEWLINE = '\n';
const SPACE = ' ';
const LINE_BREAKS = /\r\n?/g;
const NESTED_LINE = /\n/g;

function isContainer(value)
{
    return value !== null && typeof value === 'object';
}

function canonicalText(value, indent)
{
    return `${
        JSON.stringify(
            value,
            null,
            indent,
        )
    }${NEWLINE}`;
}

function levelIndent(indent, level)
{
    return SPACE.repeat(indent * level);
}

function indentedJson(
    value,
    indent,
    level,
)
{
    const itemIndent = levelIndent(indent, level + 1);
    return JSON.stringify(
        value,
        null,
        indent,
    ).replace(NESTED_LINE, `${NEWLINE}${itemIndent}`);
}

function sameShape(original, value)
{
    const bothContainers = isContainer(original) && isContainer(value);
    return bothContainers && Array.isArray(original) === Array.isArray(value);
}

// A changed object member laid out over lines is spliced too, so its untouched members keep
// their own layout (inline arrays stay inline).
function splicesInside(item, member)
{
    const isObject = isContainer(member) && !Array.isArray(member);
    return isObject && item.raw.includes(NEWLINE) && sameShape(JSON.parse(item.raw), member);
}

function memberText(
    items,
    key,
    member,
    indent,
    level,
)
{
    const reused = items.byCanonical.get(JSON.stringify([key, member]));
    if (reused !== undefined)
    {
        return reused;
    }
    const item = key === null
        ? undefined
        : items.byKey.get(key);
    if (item && splicesInside(item, member))
    {
        return spliceItems(
            item.raw,
            member,
            indent,
            level + 1,
        );
    }
    return indentedJson(
        member,
        indent,
        level,
    );
}

function joinItems(
    parts,
    isArray,
    indent,
    level,
)
{
    const [open, close] = isArray
        ? ['[', ']']
        : ['{', '}'];
    if (parts.length === 0)
    {
        return `${open}${close}`;
    }
    const itemIndent = levelIndent(indent, level + 1);
    const closeIndent = levelIndent(indent, level);
    const body = parts.join(`,${NEWLINE}${itemIndent}`);
    return `${open}${NEWLINE}${itemIndent}${body}${NEWLINE}${closeIndent}${close}`;
}

function indexItems(original)
{
    const { isArray, items } = TopLevelItems(original);
    const byCanonical = new Map();
    const byKey = new Map();
    for (const item of items)
    {
        byCanonical.set(JSON.stringify([item.key, JSON.parse(item.raw)]), item.raw);
        byKey.set(item.key, item);
    }
    return {
        isArray,
        byCanonical,
        byKey,
    };
}

// `original` is the raw text of one container at depth `level`; `value` is its new value.
function spliceItems(
    original,
    value,
    indent,
    level,
)
{
    const items = indexItems(original);
    const parts = items.isArray
        ? value.map((item) =>
            memberText(
                items,
                null,
                item,
                indent,
                level,
            )
        )
        : Object.entries(value).map(([key, member]) =>
        {
            return `${JSON.stringify(key)}: ${
                memberText(
                    items,
                    key,
                    member,
                    indent,
                    level,
                )
            }`;
        });
    return joinItems(
        parts,
        items.isArray,
        indent,
        level,
    );
}

/** `value` as file text in the layout of `originalText`, indented by `indent` spaces. */
export function FormatJsonLike(
    originalText,
    value,
    indent,
)
{
    const fresh = canonicalText(value, indent);
    const original = String(originalText ?? '').replace(LINE_BREAKS, NEWLINE);
    let parsed;
    try
    {
        parsed = JSON.parse(original);
    }
    catch
    {
        return fresh;
    }
    if (canonicalText(parsed, indent) === original || !sameShape(parsed, value))
    {
        return fresh;
    }
    const top = spliceItems(
        original,
        value,
        indent,
        0,
    );
    return `${top}${NEWLINE}`;
}
