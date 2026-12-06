// A small JavaScript tokenizer for the code index: identifiers, strings, numbers, punctuation and
// operators with their line, skipping comments and keeping template and regex literals opaque.
const FIRST_LINE = 1;
const NEWLINE = '\n';
const QUOTES = new Set(['\'', '"']);
const BACKTICK = '`';
const SLASH = '/';
const IDENTIFIER_START = /[A-Za-z_$]/;
const IDENTIFIER_PART = /[A-Za-z0-9_$]/;
const DIGIT = /[0-9]/;
const NUMBER_PART = /[0-9a-zA-Z_.]/;
const WHITESPACE = /\s/;
const OPERATOR_CHARACTERS = new Set('=!<>&|+-*%^~?'.split(''));
const OPEN_BRACKETS = new Set(['(', '[', '{']);
const CLOSE_BRACKETS = new Set([')', ']', '}']);
const KEYWORDS_BEFORE_REGEX = new Set([
    'return',
    'typeof',
    'case',
    'in',
    'of',
    'delete',
    'void',
    'throw',
    'new',
    'else',
    'do',
]);

/** The kinds of token the tokenizer gives. */
export const TokenTypes = Object.freeze({
    identifier: 'identifier',
    string: 'string',
    number: 'number',
    punctuation: 'punctuation',
    operator: 'operator',
    template: 'template',
    regex: 'regex',
});

function isDivision(previous)
{
    if (!previous)
    {
        return false;
    }
    if (previous.type === TokenTypes.punctuation)
    {
        return CLOSE_BRACKETS.has(previous.value);
    }
    if (previous.type === TokenTypes.identifier)
    {
        return !KEYWORDS_BEFORE_REGEX.has(previous.value);
    }
    return [
        TokenTypes.string,
        TokenTypes.number,
        TokenTypes.template,
        TokenTypes.regex,
    ].includes(previous.type);
}

function skipLineComment(source, at)
{
    const end = source.indexOf(NEWLINE, at);
    return end === -1
        ? source.length
        : end;
}

function skipBlockComment(source, at)
{
    const end = source.indexOf('*/', at + 2);
    return end === -1
        ? source.length
        : end + 2;
}

function readString(source, at)
{
    const quote = source[at];
    let value = '';
    let cursor = at + 1;
    while (cursor < source.length && source[cursor] !== quote)
    {
        if (source[cursor] === '\\')
        {
            cursor += 1;
        }
        value += source[cursor];
        cursor += 1;
    }
    return {
        value,
        end: cursor + 1,
    };
}

function skipExpression(source, from)
{
    let depth = 1;
    let cursor = from;
    while (cursor < source.length && depth > 0)
    {
        depth += source[cursor] === '{'
            ? 1
            : 0;
        depth -= source[cursor] === '}'
            ? 1
            : 0;
        cursor += 1;
    }
    return cursor;
}

function skipTemplate(source, at)
{
    let cursor = at + 1;
    while (cursor < source.length && source[cursor] !== BACKTICK)
    {
        if (source[cursor] === '\\')
        {
            cursor += 1;
        }
        else if (source[cursor] === '$' && source[cursor + 1] === '{')
        {
            cursor = skipExpression(source, cursor + 2) - 1;
        }
        cursor += 1;
    }
    return cursor + 1;
}

function skipRegex(source, at)
{
    let cursor = at + 1;
    let inClass = false;
    while (cursor < source.length && (inClass || source[cursor] !== SLASH))
    {
        if (source[cursor] === '\\')
        {
            cursor += 1;
        }
        else if (source[cursor] === '[')
        {
            inClass = true;
        }
        else if (source[cursor] === ']')
        {
            inClass = false;
        }
        cursor += 1;
    }
    cursor += 1;
    while (IDENTIFIER_PART.test(source[cursor] ?? ''))
    {
        cursor += 1;
    }
    return cursor;
}

function readWhile(source, at, pattern)
{
    let cursor = at;
    while (cursor < source.length && pattern.test(source[cursor]))
    {
        cursor += 1;
    }
    return cursor;
}

function readOperator(source, at)
{
    let cursor = at;
    while (cursor < source.length && OPERATOR_CHARACTERS.has(source[cursor]))
    {
        cursor += 1;
    }
    return cursor;
}

function countLines(text)
{
    return text.split(NEWLINE).length - 1;
}

// One token at the cursor, or a skip (comment, space) the loop steps over.
function nextPiece(source, at, previous)
{
    const character = source[at];
    const following = source[at + 1];
    if (character === SLASH && following === SLASH)
    {
        return { end: skipLineComment(source, at) };
    }
    if (character === SLASH && following === '*')
    {
        return { end: skipBlockComment(source, at) };
    }
    if (WHITESPACE.test(character))
    {
        return { end: at + 1 };
    }
    if (QUOTES.has(character))
    {
        const read = readString(source, at);
        return {
            type: TokenTypes.string,
            value: read.value,
            end: read.end,
        };
    }
    if (character === BACKTICK)
    {
        return {
            type: TokenTypes.template,
            end: skipTemplate(source, at),
        };
    }
    if (character === SLASH && !isDivision(previous))
    {
        return {
            type: TokenTypes.regex,
            end: skipRegex(source, at),
        };
    }
    return wordPiece(source, at);
}

function wordPiece(source, at)
{
    const character = source[at];
    if (IDENTIFIER_START.test(character))
    {
        const end = readWhile(source, at, IDENTIFIER_PART);
        return {
            type: TokenTypes.identifier,
            value: source.slice(at, end),
            end,
        };
    }
    if (DIGIT.test(character))
    {
        const end = readWhile(source, at, NUMBER_PART);
        return {
            type: TokenTypes.number,
            value: source.slice(at, end),
            end,
        };
    }
    if (OPERATOR_CHARACTERS.has(character))
    {
        const end = readOperator(source, at);
        return {
            type: TokenTypes.operator,
            value: source.slice(at, end),
            end,
        };
    }
    return {
        type: TokenTypes.punctuation,
        value: character,
        end: at + 1,
    };
}

/** Every token of the source in order: { type, value, line, depth } (depth is the bracket depth). */
export function Tokenize(source)
{
    const tokens = [];
    let cursor = 0;
    let line = FIRST_LINE;
    let depth = 0;
    while (cursor < source.length)
    {
        const piece = nextPiece(source, cursor, tokens.at(-1));
        if (piece.type)
        {
            const closes = piece.type === TokenTypes.punctuation && CLOSE_BRACKETS.has(piece.value);
            depth -= closes
                ? 1
                : 0;
            tokens.push({
                type: piece.type,
                value: piece.value,
                line,
                depth,
            });
            const opens = piece.type === TokenTypes.punctuation && OPEN_BRACKETS.has(piece.value);
            depth += opens
                ? 1
                : 0;
        }
        line += countLines(source.slice(cursor, piece.end));
        cursor = piece.end;
    }
    return tokens;
}
