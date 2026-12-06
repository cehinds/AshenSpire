// What the code index reads out of a source file's tokens: where a name is declared, the keys of
// an object table, the strings of a list, and the places a string is passed to or compared in.
import { TokenTypes } from './tokens.js';

const DECLARATION_WORDS = new Set([
    'const',
    'let',
    'var',
    'function',
    'class',
]);
const OPEN_OBJECT = '{';
const OPEN_ARRAY = '[';
const OPEN_CALL = '(';
const COMMA = ',';
const COLON = ':';
const SPREAD_END = '.';
const EQUALS_OPERATORS = new Set(['===', '==']);
const CASE_WORD = 'case';
const NOT_FOUND = -1;

function isPunctuation(token, value)
{
    return token?.type === TokenTypes.punctuation && token.value === value;
}

/** The index of the token that declares the name (const, let, var, function or class), or -1. */
export function FindDeclaration(tokens, name)
{
    return tokens.findIndex((token, at) => token.type === TokenTypes.identifier
        && token.value === name
        && tokens[at - 1]?.type === TokenTypes.identifier
        && DECLARATION_WORDS.has(tokens[at - 1].value));
}

function openingAfter(tokens, from, bracket)
{
    return tokens.findIndex((token, at) => at > from && isPunctuation(token, bracket));
}

// The first opening bracket of the statement that starts at `from`, or -1 when it has none.
function openingInStatement(tokens, from, bracket)
{
    const depth = tokens[from].depth;
    for (let at = from + 1; at < tokens.length; at += 1)
    {
        if (isPunctuation(tokens[at], ';') && tokens[at].depth === depth)
        {
            return NOT_FOUND;
        }
        if (isPunctuation(tokens[at], bracket))
        {
            return at;
        }
    }
    return NOT_FOUND;
}

function keyOf(tokens, at)
{
    const token = tokens[at];
    const following = tokens[at + 1];
    const startsKey = token.type === TokenTypes.identifier || token.type === TokenTypes.string;
    const endsKey = isPunctuation(following, COLON)
        || isPunctuation(following, OPEN_CALL)
        || isPunctuation(following, COMMA)
        || isPunctuation(following, '}');
    return startsKey && endsKey
        ? token.value
        : null;
}

function followsSeparator(tokens, at, openAt)
{
    return at === openAt + 1
        || isPunctuation(tokens[at - 1], COMMA);
}

/**
 * The keys of the object literal that follows the declaration, with the line each is written on:
 * [{ name, line }]. Only the table's own keys count, not those of nested objects.
 */
export function TableKeys(tokens, declarationAt)
{
    const openAt = openingAfter(tokens, declarationAt, OPEN_OBJECT);
    if (openAt === NOT_FOUND)
    {
        return [];
    }
    const depth = tokens[openAt].depth + 1;
    const keys = [];
    for (let at = openAt + 1; tokens[at]?.depth >= depth; at += 1)
    {
        const name = tokens[at].depth === depth && followsSeparator(tokens, at, openAt)
            ? keyOf(tokens, at)
            : null;
        if (name !== null)
        {
            keys.push({
                name,
                line: tokens[at].line,
            });
        }
    }
    return keys;
}

/** The strings written directly in the array literal that follows the declaration. */
export function ListStrings(tokens, declarationAt)
{
    const openAt = openingInStatement(tokens, declarationAt, OPEN_ARRAY);
    if (openAt === NOT_FOUND)
    {
        return [];
    }
    const depth = tokens[openAt].depth + 1;
    const strings = [];
    for (let at = openAt + 1; tokens[at]?.depth >= depth; at += 1)
    {
        if (tokens[at].depth === depth && tokens[at].type === TokenTypes.string)
        {
            strings.push({
                name: tokens[at].value,
                line: tokens[at].line,
            });
        }
    }
    return strings;
}

function stringArgument(tokens, openAt)
{
    const first = tokens[openAt + 1];
    if (first?.type === TokenTypes.string)
    {
        return first;
    }
    let at = openAt + 1;
    while (tokens[at]?.type === TokenTypes.identifier || isPunctuation(tokens[at], SPREAD_END))
    {
        at += 1;
    }
    const second = tokens[at + 1];
    return isPunctuation(tokens[at], COMMA) && second?.type === TokenTypes.string
        ? second
        : null;
}

/** Every call of one of the functions that passes a string first, or after one plain argument. */
export function CallStrings(tokens, functionNames)
{
    const sites = [];
    tokens.forEach((token, at) =>
    {
        const isCall = token.type === TokenTypes.identifier
            && functionNames.includes(token.value)
            && isPunctuation(tokens[at + 1], OPEN_CALL);
        const argument = isCall
            ? stringArgument(tokens, at + 1)
            : null;
        if (argument)
        {
            sites.push({
                name: argument.value,
                line: argument.line,
                at,
            });
        }
    });
    return sites;
}

/** Every `<subject> === 'x'` (subject being one of the names) and every `case 'x'`. */
export function ComparedStrings(tokens, subjectNames)
{
    const sites = [];
    tokens.forEach((token, at) =>
    {
        const next = tokens[at + 1];
        const after = tokens[at + 2];
        const isComparison = token.type === TokenTypes.identifier
            && subjectNames.includes(token.value)
            && next?.type === TokenTypes.operator
            && EQUALS_OPERATORS.has(next.value)
            && after?.type === TokenTypes.string;
        const isCase = token.type === TokenTypes.identifier
            && token.value === CASE_WORD
            && next?.type === TokenTypes.string;
        const literal = isComparison
            ? after
            : next;
        if (isComparison || isCase)
        {
            sites.push({
                name: literal.value,
                line: literal.line,
                at,
            });
        }
    });
    return sites;
}

function listOpening(tokens, listKey)
{
    const keyAt = listKey
        ? tokens.findIndex((token, at) => token.type === TokenTypes.string
            && token.value === listKey
            && isPunctuation(tokens[at + 1], COLON)
            && isPunctuation(tokens[at + 2], OPEN_ARRAY))
        : NOT_FOUND;
    if (!listKey)
    {
        return tokens.findIndex(token => isPunctuation(token, OPEN_ARRAY));
    }
    return keyAt === NOT_FOUND
        ? NOT_FOUND
        : keyAt + 2;
}

function idOfRecord(tokens, openAt, idField)
{
    const depth = tokens[openAt].depth + 1;
    for (let at = openAt + 1; tokens[at]?.depth >= depth; at += 1)
    {
        const isId = tokens[at].depth === depth
            && tokens[at].type === TokenTypes.string
            && tokens[at].value === idField
            && isPunctuation(tokens[at + 1], COLON);
        if (isId)
        {
            return tokens[at + 2];
        }
    }
    return null;
}

/**
 * The records of a JSON list (the array under listKey, or the top-level one): each record's id
 * and the line it is written on, [{ name, line }].
 */
export function RecordIds(tokens, listKey, idField)
{
    const openAt = listOpening(tokens, listKey);
    if (openAt === NOT_FOUND)
    {
        return [];
    }
    const depth = tokens[openAt].depth + 1;
    const records = [];
    for (let at = openAt + 1; tokens[at]?.depth >= depth; at += 1)
    {
        const id = isPunctuation(tokens[at], OPEN_OBJECT) && tokens[at].depth === depth
            ? idOfRecord(tokens, at, idField)
            : null;
        if (id)
        {
            records.push({
                name: id.value,
                line: id.line,
            });
        }
    }
    return records;
}

/** The name of the top-level function or constant the token at `at` sits in, or undefined. */
export function EnclosingSymbol(tokens, at)
{
    for (let back = at; back >= 0; back -= 1)
    {
        const token = tokens[back];
        const next = tokens[back + 1];
        const declares = token.depth === 0
            && token.type === TokenTypes.identifier
            && DECLARATION_WORDS.has(token.value)
            && next?.type === TokenTypes.identifier;
        if (declares)
        {
            return next.value;
        }
    }
    return undefined;
}

/** The line of the first property of the JSON text with this key (at any depth), or undefined. */
export function PropertyLine(tokens, key)
{
    const found = tokens.find((token, at) => token.type === TokenTypes.string
        && token.value === key
        && isPunctuation(tokens[at + 1], COLON));
    return found?.line;
}
