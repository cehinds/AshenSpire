// src/model/triggerRuleTextTokens.js — cuts the sentence into words, {braces} and punctuation,
// and walks them. A failure carries the character range of the part that is wrong. Pure.
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { triggerRuleText as TEXT } from '../content/generated/triggerRuleText.js';

const {
    syntax: SYNTAX,
    tokenKinds: KINDS,
    messages: MESSAGES,
} = TEXT;

const STEP = attributeTriggersConfig.numbers.one;
const NOT_FOUND = -STEP;
const PUNCTUATION = [
    SYNTAX.clauseSeparator,
    SYNTAX.actionStart,
    SYNTAX.actionSeparator,
    SYNTAX.sentenceEnd,
    SYNTAX.groupOpen,
    SYNTAX.groupClose,
];
const WORD_CHAR = /[A-Za-z]/;
const SPACES = /\s+/g;
const BLANK = /\s/;

function fill(template, tokens)
{
    return template.replace(/\{(\w+)\}/g, (match, name) => (
        Object.hasOwn(tokens, name)
            ? String(tokens[name])
            : match
    ));
}

/** A reading failure; `result()` is the { ok: false, at, end, message } the parser returns. */
export class TextFailure extends Error
{
    constructor(at, end, message)
    {
        super(message);
        this.at = at;
        this.end = end;
    }

    static at(token, template, text = token.text)
    {
        return new TextFailure(token.at, token.end, fill(template, { text }));
    }

    /** A failure on `length` characters of the token's text, from `offset`, inside its braces. */
    static within(token, offset, length, template, text)
    {
        const start = token.at + SYNTAX.braceOpen.length + offset;
        return new TextFailure(start, start + length, fill(template, { text }));
    }

    static unexpected(token, expected)
    {
        return new TextFailure(
            token.at,
            token.end,
            fill(MESSAGES.unexpectedToken, {
                expected,
                text: token.text,
            }),
        );
    }

    result()
    {
        return {
            ok: false,
            at: this.at,
            end: this.end,
            message: this.message,
        };
    }
}

// The index of the } that closes the brace opened at `start`; a \ makes the next character plain.
function findClose(text, start)
{
    let index = start + SYNTAX.braceOpen.length;
    while (index < text.length)
    {
        if (text[index] === SYNTAX.escape)
        {
            index += STEP;
        }
        else if (text[index] === SYNTAX.braceClose)
        {
            return index;
        }
        index += STEP;
    }
    return NOT_FOUND;
}

function unescape(content)
{
    let plain = SYNTAX.empty;
    for (let index = 0; index < content.length; index += STEP)
    {
        const isEscape = content[index] === SYNTAX.escape && index + STEP < content.length;
        index += isEscape
            ? STEP
            : 0;
        plain += content[index];
    }
    return plain;
}

function readBrace(text, start)
{
    const close = findClose(text, start);
    if (close === NOT_FOUND)
    {
        throw new TextFailure(start, text.length, MESSAGES.unclosedBrace);
    }
    const content = text.slice(start + SYNTAX.braceOpen.length, close);
    return {
        kind: KINDS.brace,
        text: unescape(content).trim().replace(SPACES, SYNTAX.space),
        at: start,
        end: close + SYNTAX.braceClose.length,
    };
}

function readWord(text, start)
{
    let end = start;
    while (end < text.length && WORD_CHAR.test(text[end]))
    {
        end += STEP;
    }
    return {
        kind: KINDS.word,
        text: text.slice(start, end),
        at: start,
        end,
    };
}

function readToken(text, start)
{
    const char = text[start];
    if (char === SYNTAX.braceOpen)
    {
        return readBrace(text, start);
    }
    if (WORD_CHAR.test(char))
    {
        return readWord(text, start);
    }
    if (PUNCTUATION.includes(char))
    {
        return {
            kind: KINDS.punct,
            text: char,
            at: start,
            end: start + char.length,
        };
    }
    throw new TextFailure(
        start,
        start + char.length,
        fill(MESSAGES.unexpectedCharacter, { text: char }),
    );
}

/** The sentence as tokens { kind, text, at, end }; throws a TextFailure on a stray character. */
export function Tokenize(text)
{
    const tokens = [];
    let index = 0;
    while (index < text.length)
    {
        if (BLANK.test(text[index]))
        {
            index += STEP;
            continue;
        }
        const token = readToken(text, index);
        tokens.push(token);
        index = token.end;
    }
    tokens.endAt = text.length;
    return tokens;
}

/** A cursor over the tokens, with the word and punctuation checks the parser asks. */
export class TokenReader
{
    constructor(tokens)
    {
        this.tokens = tokens;
        this.index = 0;
    }

    peek()
    {
        return this.tokens[this.index];
    }

    atEnd()
    {
        return this.index >= this.tokens.length;
    }

    next(expected = MESSAGES.unexpectedToken)
    {
        if (this.atEnd())
        {
            throw new TextFailure(
                this.tokens.endAt,
                this.tokens.endAt,
                fill(MESSAGES.unexpectedEnd, { expected }),
            );
        }
        const token = this.tokens[this.index];
        this.index += STEP;
        return token;
    }

    isWord(word)
    {
        const token = this.peek();
        return token?.kind === KINDS.word && token.text.toLowerCase() === word.toLowerCase();
    }

    isPunct(char)
    {
        return this.isPunctToken(this.peek(), char);
    }

    isPunctToken(token, char)
    {
        return token?.kind === KINDS.punct && token.text === char;
    }
}
