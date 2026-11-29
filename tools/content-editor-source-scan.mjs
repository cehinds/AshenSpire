// Reads just enough JavaScript to name the keys of an object literal passed to a string lookup.
// It skips strings, template expressions, comments and nested brackets; it is not a full parser.
const QUOTES = '\'"`';
const OPENERS = '([{';
const CLOSERS = ')]}';
const BACKSLASH = '\\';
const TEMPLATE_QUOTE = '`';
const TEMPLATE_HOLE = '${';
const LINE_COMMENT = '//';
const BLOCK_COMMENT = '/*';
const BLOCK_COMMENT_END = '*/';
const NEWLINE = '\n';
const SPREAD = '...';
const COMPUTED_KEY = '[';
const PROPERTY_END = ',';
const OBJECT_END = '}';
const IDENTIFIER = /[A-Za-z_$][\w$]*/y;
const SPACE = /\s/;

function skipComment(text, index)
{
    if (text.startsWith(LINE_COMMENT, index))
    {
        const end = text.indexOf(NEWLINE, index);
        return end < 0
            ? text.length
            : end + 1;
    }
    if (text.startsWith(BLOCK_COMMENT, index))
    {
        const end = text.indexOf(BLOCK_COMMENT_END, index + BLOCK_COMMENT.length);
        return end < 0
            ? text.length
            : end + BLOCK_COMMENT_END.length;
    }
    return index;
}

// The index after the string that opens at `index`, template holes included.
function skipString(text, index)
{
    const quote = text[index];
    for (let cursor = index + 1; cursor < text.length; cursor += 1)
    {
        if (text[cursor] === BACKSLASH)
        {
            cursor += 1;
            continue;
        }
        if (text[cursor] === quote)
        {
            return cursor + 1;
        }
        if (quote === TEMPLATE_QUOTE && text.startsWith(TEMPLATE_HOLE, cursor))
        {
            cursor = SkipBalanced(text, cursor + 1) - 1;
        }
    }
    return text.length;
}

// The index of the next character that is code rather than space or a comment.
function skipSpace(text, index)
{
    let cursor = index;
    while (cursor < text.length)
    {
        const afterComment = skipComment(text, cursor);
        if (afterComment !== cursor)
        {
            cursor = afterComment;
            continue;
        }
        if (!SPACE.test(text[cursor]))
        {
            return cursor;
        }
        cursor += 1;
    }
    return cursor;
}

// The index of the next `,` or `}` that belongs to the object itself, not a nested value.
function propertyEnd(text, index)
{
    let cursor = index;
    while (cursor < text.length)
    {
        const character = text[cursor];
        if (character === PROPERTY_END || character === OBJECT_END)
        {
            return cursor;
        }
        cursor = OPENERS.includes(character)
            ? SkipBalanced(text, cursor)
            : skipToken(text, cursor);
    }
    return cursor;
}

function skipToken(text, index)
{
    if (QUOTES.includes(text[index]))
    {
        return skipString(text, index);
    }
    const afterComment = skipComment(text, index);
    return afterComment === index
        ? index + 1
        : afterComment;
}

// { key, end } for the property name at `index`; key is null for a spread or computed name.
function readKey(text, index)
{
    const isSpread = text.startsWith(SPREAD, index);
    if (isSpread || text[index] === COMPUTED_KEY)
    {
        return {
            key: null,
            end: index,
        };
    }
    if (QUOTES.includes(text[index]))
    {
        const end = skipString(text, index);
        return {
            key: text.slice(index + 1, end - 1),
            end,
        };
    }
    IDENTIFIER.lastIndex = index;
    const key = IDENTIFIER.exec(text)?.[0] ?? null;
    return {
        key,
        end: index + (key?.length ?? 0),
    };
}

// The index after the bracket that closes the one opening at `index`.
export function SkipBalanced(text, index)
{
    let depth = 0;
    let cursor = index;
    while (cursor < text.length)
    {
        const character = text[cursor];
        if (OPENERS.includes(character))
        {
            depth += 1;
        }
        if (CLOSERS.includes(character))
        {
            depth -= 1;
        }
        if (depth === 0)
        {
            return cursor + 1;
        }
        cursor = OPENERS.includes(character) || CLOSERS.includes(character)
            ? cursor + 1
            : skipToken(text, cursor);
    }
    return text.length;
}

// { keys, open } for the object literal whose `{` is at `index`; open when a spread or a
// computed key means the keys cannot all be named.
export function ObjectLiteralKeys(text, index)
{
    const keys = [];
    let open = false;
    let cursor = skipSpace(text, index + 1);
    while (cursor < text.length && text[cursor] !== OBJECT_END)
    {
        const name = readKey(text, cursor);
        open = open || name.key === null;
        if (name.key !== null)
        {
            keys.push(name.key);
        }
        const end = propertyEnd(text, name.end);
        cursor = text[end] === PROPERTY_END
            ? skipSpace(text, end + 1)
            : end;
    }
    return {
        keys,
        open,
    };
}

// The index of the next code character after `index`, skipping space and comments.
export function NextCode(text, index)
{
    return skipSpace(text, index);
}
