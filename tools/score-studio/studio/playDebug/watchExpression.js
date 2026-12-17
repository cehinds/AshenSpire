// The Watch pane's pinned expressions: a field path (e1.hp), a number, + - * / and brackets,
// read against the watch tree. No eval: a small parser of its own, so a typo only gives an error.
import { ValueAtPath } from './breakpointRules.js';

const PATH_START = /[A-Za-z_]/;
const PATH_PART = /[A-Za-z0-9_.:]/;
const NUMBER_PART = /[0-9.]/;
const SPACE = /\s/;
const PRODUCT = ['*', '/'];
const SUM = ['+', '-'];
const OPEN = '(';
const CLOSE = ')';
const MINUS = '-';
const NO_VALUE = 0;
const Kinds = Object.freeze({
    path: 'path',
    number: 'number',
    mark: 'mark',
});
const Failures = Object.freeze({
    end: 'end',
    extra: 'extra',
});
const START = 0;
const ONE = 1;
const Operations = Object.freeze({
    '+': (left, right) => left + right,
    '-': (left, right) => left - right,
    '*': (left, right) => left * right,
    '/': (left, right) => left / right,
});

function readWhile(text, from, test)
{
    let end = from;
    while (end < text.length && test(text[end]))
    {
        end += ONE;
    }
    return end;
}

function tokenize(text)
{
    const tokens = [];
    let at = START;
    while (at < text.length)
    {
        const char = text[at];
        if (SPACE.test(char))
        {
            at += ONE;
            continue;
        }
        const test = [
            [PATH_START, PATH_PART, Kinds.path],
            [NUMBER_PART, NUMBER_PART, Kinds.number],
        ].find(([first]) => first.test(char));
        const end = test
            ? readWhile(text, at, (next) => test[ONE].test(next))
            : at + ONE;
        tokens.push({
            kind: test?.[2] ?? Kinds.mark,
            text: text.slice(at, end),
        });
        at = end;
    }
    return tokens;
}

function parser(tokens, tree)
{
    let at = START;
    const peek = () => tokens[at]?.text;
    const take = () =>
    {
        at += ONE;
        return tokens[at - ONE];
    };

    function factor()
    {
        const token = take();
        if (!token)
        {
            throw new Error(Failures.end);
        }
        if (token.kind === Kinds.number)
        {
            return Number(token.text);
        }
        if (token.kind === Kinds.path)
        {
            return Number(ValueAtPath(tree, token.text) ?? NO_VALUE);
        }
        if (token.text === MINUS)
        {
            return -factor();
        }
        if (token.text !== OPEN)
        {
            throw new Error(token.text);
        }
        const inner = sum();
        if (take()?.text !== CLOSE)
        {
            throw new Error(CLOSE);
        }
        return inner;
    }

    function chain(next, marks)
    {
        let value = next();
        while (marks.includes(peek()))
        {
            const operation = Operations[take().text];
            value = operation(value, next());
        }
        return value;
    }

    function product()
    {
        return chain(factor, PRODUCT);
    }

    function sum()
    {
        return chain(product, SUM);
    }

    return {
        run()
        {
            const value = sum();
            if (at < tokens.length)
            {
                throw new Error(Failures.extra);
            }
            return value;
        },
    };
}

/** True when the text is only a field path, which may show any value (a name, a list). */
export function IsPathOnly(text)
{
    const tokens = tokenize(text);
    return tokens.length === ONE && tokens[START].kind === Kinds.path;
}

/**
 * The value of the text against the tree: { ok: true, value } or { ok: false }. A lone path shows
 * whatever it holds; anything else is a number, and a path with no value counts as 0.
 */
export function EvaluateExpression(text, tree)
{
    try
    {
        if (IsPathOnly(text))
        {
            const value = ValueAtPath(tree, text.trim());
            return value === undefined
                ? { ok: false }
                : {
                    ok: true,
                    value,
                };
        }
        const value = parser(tokenize(text), tree).run();
        return Number.isFinite(value)
            ? {
                ok: true,
                value,
            }
            : { ok: false };
    }
    catch
    {
        return { ok: false };
    }
}
