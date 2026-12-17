// src/model/triggerRuleTextParse.js — reads the one-sentence text form of a triggered rule back
// into { when, if, limits, odds, do }. A failure is { ok: false, at, end, message } with the
// character range of the part that is wrong. Pure; every word and message comes from config.
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { triggerRuleText as TEXT } from '../content/generated/triggerRuleText.js';
import { EVENT_KEYWORDS as EVENTS } from './triggerRuleKeywords.js';
import { NormalizeTriggerRule, JoinConditionNodes } from './triggerRuleTextForm.js';
import { HasSharedPrefix, ParseShared, SHARED_KINDS } from './triggerRuleTextShared.js';
import { TokenReader, TextFailure, Tokenize } from './triggerRuleTextTokens.js';
import {
    KeyOfKeyword,
    KeywordMatch,
    ParseActionAmount,
    ParseComparison,
    ParseNumber,
} from './triggerRuleTextTerms.js';

const {
    combinators: COMBINATORS,
    numbers: NUMS,
    percentScale: PERCENT_SCALE,
} = attributeTriggersConfig;
const {
    syntax: SYNTAX,
    words: WORDS,
    cardTypes: CARD_TYPES,
    conditions: CONDITIONS,
    valueConditions: VALUE_CONDITIONS,
    ops: OPS,
    opArguments: OP_ARGUMENTS,
    targets: TARGETS,
    limitWords: LIMIT_WORDS,
    limitWordAliases: LIMIT_WORD_ALIASES,
    roundings: ROUNDINGS,
    flags: FLAGS,
    partNames: PART_NAMES,
    clauseFields: CLAUSE_FIELDS,
    nodeKinds: NODE_KINDS,
    tokenKinds: KINDS,
} = TEXT;

function expectBrace(reader, expectedMessage)
{
    const token = reader.next(expectedMessage);
    if (token.kind !== KINDS.brace)
    {
        throw TextFailure.unexpected(token, expectedMessage);
    }
    return token;
}

function parseEvent(reader)
{
    const token = expectBrace(reader, TEXT.messages.expectedEvent);
    const name = KeyOfKeyword(EVENTS, token.text);
    if (name === undefined)
    {
        throw TextFailure.at(token, TEXT.messages.unknownEvent);
    }
    return name;
}

function parseWhen(reader)
{
    const names = [parseEvent(reader)];
    while (reader.isWord(WORDS.or))
    {
        reader.next();
        names.push(parseEvent(reader));
    }
    return names.length === NUMS.one
        ? names[0]
        : { [COMBINATORS.any]: names };
}

function parseValueCondition(token)
{
    const field = VALUE_CONDITIONS.find(candidate => (
        KeywordMatch(CONDITIONS[candidate], token.text)
    ));
    if (field === undefined)
    {
        return null;
    }
    const value = KeywordMatch(CONDITIONS[field], token.text).rest;
    if (value === SYNTAX.empty)
    {
        throw TextFailure.at(token, TEXT.messages.missingArgument, CONDITIONS[field]);
    }
    return { [field]: value };
}

function parseLeaf(token, vocab)
{
    if (HasSharedPrefix(SHARED_KINDS.predicate, token.text))
    {
        return ParseShared(SHARED_KINDS.predicate, token);
    }
    if (token.text.toLowerCase() === CONDITIONS.never.toLowerCase())
    {
        return { [COMBINATORS.any]: [] };
    }
    const cardType = KeyOfKeyword(CARD_TYPES, token.text);
    if (cardType !== undefined)
    {
        return { cardType };
    }
    return ParseComparison(token, vocab)
        ?? parseValueCondition(token)
        ?? failUnknownCondition(token);
}

function failUnknownCondition(token)
{
    throw TextFailure.at(token, TEXT.messages.unknownCondition);
}

function parseUnary(reader, vocab)
{
    if (reader.isWord(WORDS.not))
    {
        reader.next();
        return { [COMBINATORS.not]: parseUnary(reader, vocab) };
    }
    if (reader.isPunct(SYNTAX.groupOpen))
    {
        reader.next();
        const inner = parseOr(reader, vocab);
        const close = reader.next(TEXT.messages.expectedGroupClose);
        if (!reader.isPunctToken(close, SYNTAX.groupClose))
        {
            throw TextFailure.unexpected(close, TEXT.messages.expectedGroupClose);
        }
        return inner;
    }
    return parseLeaf(expectBrace(reader, TEXT.messages.expectedCondition), vocab);
}

function parseJoined(reader, vocab, join, parsePart)
{
    const parts = [parsePart(reader, vocab)];
    while (reader.isWord(join.word))
    {
        reader.next();
        parts.push(parsePart(reader, vocab));
    }
    return parts.length === NUMS.one
        ? parts[0]
        : JoinConditionNodes(join.combinator, parts);
}

const AND_JOIN = {
    word: WORDS.and,
    combinator: COMBINATORS.all,
};
const OR_JOIN = {
    word: WORDS.or,
    combinator: COMBINATORS.any,
};

function parseAnd(reader, vocab)
{
    return parseJoined(reader, vocab, AND_JOIN, parseUnary);
}

function parseOr(reader, vocab)
{
    return parseJoined(reader, vocab, OR_JOIN, parseAnd);
}

function parseOdds(token, rule)
{
    const pct = ParseNumber(token, token.text.slice(NUMS.zero, -NUMS.one));
    if (pct < NUMS.zero || pct > PERCENT_SCALE)
    {
        throw TextFailure.at(token, TEXT.messages.badChance);
    }
    rule.odds = [...(rule.odds ?? []), { pct }];
}

function parseLimit(token, rule)
{
    const [maxText, perWord, limitWord = SYNTAX.empty] = token.text.split(SYNTAX.space);
    const per = KeyOfKeyword(LIMIT_WORDS, limitWord)
        ?? LIMIT_WORD_ALIASES[limitWord.toLowerCase()];
    if (perWord?.toLowerCase() !== WORDS.per || per === undefined)
    {
        throw TextFailure.at(token, TEXT.messages.unknownLimit);
    }
    const max = ParseNumber(token, maxText);
    if (!Number.isInteger(max) || max < NUMS.one)
    {
        throw TextFailure.at(token, TEXT.messages.badLimitCount, maxText);
    }
    rule.limits = [
        ...(rule.limits ?? []),
        {
            per,
            max,
        },
    ];
}

function parseLimitOrOdds(token, rule)
{
    if (token.text.endsWith(SYNTAX.percent))
    {
        parseOdds(token, rule);
        return;
    }
    parseLimit(token, rule);
}

function claimPart(rule, field, token, partName)
{
    if (rule[field] !== undefined)
    {
        throw TextFailure.at(token, TEXT.messages.repeatedPart, partName);
    }
}

function parseClause(reader, vocab, rule)
{
    const token = reader.peek();
    if (reader.isWord(WORDS.when))
    {
        claimPart(rule, CLAUSE_FIELDS.when, token, PART_NAMES.when);
        reader.next();
        rule.when = parseWhen(reader);
    }
    else if (reader.isWord(WORDS.if))
    {
        claimPart(rule, CLAUSE_FIELDS.if, token, PART_NAMES.if);
        reader.next();
        rule.if = parseOr(reader, vocab);
    }
    else if (token?.kind === KINDS.brace)
    {
        reader.next();
        parseLimitOrOdds(token, rule);
    }
    else
    {
        throw TextFailure.unexpected(token, TEXT.messages.expectedClause);
    }
}

function parseHead(reader, vocab, rule)
{
    const endsHead = () => reader.atEnd()
        || reader.isPunct(SYNTAX.actionStart)
        || reader.isPunct(SYNTAX.sentenceEnd);
    if (endsHead())
    {
        return;
    }
    parseClause(reader, vocab, rule);
    while (reader.isPunct(SYNTAX.clauseSeparator))
    {
        reader.next();
        parseClause(reader, vocab, rule);
    }
}

function parseOp(token)
{
    const [op] = Object.entries(OPS)
        .filter(([, keyword]) => KeywordMatch(keyword, token.text))
        .sort(([, first], [, second]) => second.length - first.length)
        .map(([name]) => name);
    if (op === undefined)
    {
        throw TextFailure.at(token, TEXT.messages.unknownOp);
    }
    const rest = KeywordMatch(OPS[op], token.text).rest;
    const argumentField = OP_ARGUMENTS[op];
    if (argumentField && rest === SYNTAX.empty)
    {
        throw TextFailure.at(token, TEXT.messages.missingArgument, OPS[op]);
    }
    if (!argumentField && rest !== SYNTAX.empty)
    {
        throw TextFailure.at(token, TEXT.messages.unknownOp);
    }
    return argumentField
        ? {
            op,
            [argumentField]: rest,
        }
        : { op };
}

function parseOption(token, action)
{
    const rounding = KeyOfKeyword(ROUNDINGS, token.text);
    if (rounding !== undefined)
    {
        action.rounding = rounding;
    }
    else if (token.text.toLowerCase() === FLAGS.thisTurn.toLowerCase())
    {
        action.thisTurn = true;
    }
    else
    {
        throw TextFailure.at(token, TEXT.messages.unknownFlag);
    }
}

function parseAction(reader, vocab)
{
    const opToken = expectBrace(reader, TEXT.messages.expectedAction);
    if (HasSharedPrefix(SHARED_KINDS.effect, opToken.text))
    {
        return ParseShared(SHARED_KINDS.effect, opToken);
    }
    const action = parseOp(opToken);
    const amountToken = expectBrace(reader, TEXT.messages.badAmount);
    Object.assign(action, ParseActionAmount(amountToken, vocab));
    while (reader.peek()?.kind === KINDS.brace)
    {
        parseOption(reader.next(), action);
    }
    if (reader.isWord(WORDS.to))
    {
        reader.next();
        const targetToken = expectBrace(reader, TEXT.messages.unknownTarget);
        const target = KeyOfKeyword(TARGETS, targetToken.text);
        if (target === undefined)
        {
            throw TextFailure.at(targetToken, TEXT.messages.unknownTarget);
        }
        action.target = target;
    }
    return action;
}

function parseActions(reader, vocab)
{
    const actions = [parseAction(reader, vocab)];
    while (reader.isPunct(SYNTAX.actionSeparator))
    {
        reader.next();
        actions.push(parseAction(reader, vocab));
    }
    return actions;
}

function parseSentence(tokens, vocab)
{
    const reader = new TokenReader(tokens);
    const rule = {};
    parseHead(reader, vocab, rule);
    if (reader.isPunct(SYNTAX.actionStart))
    {
        reader.next();
        rule.do = parseActions(reader, vocab);
    }
    if (reader.isPunct(SYNTAX.sentenceEnd))
    {
        reader.next();
    }
    if (!reader.atEnd())
    {
        throw TextFailure.at(reader.peek(), TEXT.messages.trailingText);
    }
    return rule;
}

/**
 * Reads the sentence into the canonical { when, if, limits, odds, do } of NormalizeTriggerRule.
 * Returns { ok: true, rule }, or { ok: false, at, end, message } for the first part that is wrong.
 */
export function ParseRuleText(text, vocab)
{
    try
    {
        const rule = parseSentence(Tokenize(text), vocab);
        return {
            ok: true,
            rule: NormalizeTriggerRule(rule),
        };
    }
    catch (failure)
    {
        if (!(failure instanceof TextFailure))
        {
            throw failure;
        }
        return failure.result();
    }
}

// Each reader takes the token reader and returns the part as the full parser builds it.
const NODE_READERS = {
    [NODE_KINDS.when]: (reader, vocab, rule) =>
    {
        rule.when = parseWhen(reader);
        return rule.when;
    },
    [NODE_KINDS.if]: (reader, vocab, rule) =>
    {
        rule.if = parseOr(reader, vocab);
        return rule.if;
    },
    [NODE_KINDS.do]: (reader, vocab, rule) =>
    {
        rule.do = [parseAction(reader, vocab)];
        return rule.do;
    },
    [NODE_KINDS.limit]: (reader, vocab, rule) =>
    {
        parseLimit(expectBrace(reader, TEXT.messages.unknownLimit), rule);
        return rule.limits;
    },
    [NODE_KINDS.odds]: (reader, vocab, rule) =>
    {
        parseOdds(expectBrace(reader, TEXT.messages.badChance), rule);
        return rule.odds;
    },
};

const NODE_FIELDS = {
    [NODE_KINDS.when]: node => node.when,
    [NODE_KINDS.if]: node => node.if,
    [NODE_KINDS.do]: node => node.do?.[NUMS.zero],
    [NODE_KINDS.limit]: node => node.limits?.[NUMS.zero],
    [NODE_KINDS.odds]: node => node.odds?.[NUMS.zero],
};

function parseNodeText(text, kind, vocab)
{
    const reader = new TokenReader(Tokenize(text));
    const rule = {};
    NODE_READERS[kind](reader, vocab, rule);
    if (!reader.atEnd())
    {
        throw TextFailure.at(reader.peek(), TEXT.messages.trailingText);
    }
    return NODE_FIELDS[kind](NormalizeTriggerRule(rule));
}

/**
 * Reads one part of a rule written with no lead word (see FormatRuleNode) into the node the full
 * parser would build for it. Returns { ok: true, node }, or { ok: false, at, end, message } with
 * offsets into `text`. An if of one member is that member; AND binds tighter than OR.
 */
export function ParseRuleNode(text, kind, vocab)
{
    if (!Object.hasOwn(NODE_READERS, kind))
    {
        const whole = {
            at: NUMS.zero,
            end: text.length,
            text: kind,
        };
        return TextFailure.at(whole, TEXT.messages.unknownNodeKind).result();
    }
    try
    {
        return {
            ok: true,
            node: parseNodeText(text, kind, vocab),
        };
    }
    catch (failure)
    {
        if (!(failure instanceof TextFailure))
        {
            throw failure;
        }
        return failure.result();
    }
}
