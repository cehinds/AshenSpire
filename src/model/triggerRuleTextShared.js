// src/model/triggerRuleTextShared.js — how a shared predicate or a raw effect of the game's
// closed vocabulary reads in the one-sentence form: {Check In Stance attack} and
// {Effect Apply Status status=bleed stacks=2}. Pure; the words and argument specs are data.
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { triggerArguments } from '../content/generated/triggerArguments.js';
import { triggerRuleText as TEXT } from '../content/generated/triggerRuleText.js';
import { EFFECT_KEYWORDS, PREDICATE_KEYWORDS } from './triggerRuleKeywords.js';
import { TextFailure } from './triggerRuleTextTokens.js';
import { KeywordMatch, ParseNumber } from './triggerRuleTextTerms.js';
import { TriggerEffectRows, TriggerPredicateRows } from './triggerVocabulary.js';

const { numbers: NUMS, predicateKey: { key: PREDICATE_KEY } } = attributeTriggersConfig;
const { argumentTypes: ARG_TYPES, names: NAMES } = triggerArguments;
const {
    syntax: SYNTAX,
    shared: SHARED,
    messages: MESSAGES,
    gapReasons: REASONS,
} = TEXT;

const STRUCTURE_TYPES = [ARG_TYPES.predicate, ARG_TYPES.predicates, ARG_TYPES.effects];
const UNSAFE_CHARS = new RegExp(SHARED.unsafePattern);
const NUMBER_TYPES = [ARG_TYPES.number, ARG_TYPES.integer];

/** The two kinds a brace can hold, each with its prefix word, keywords and argument specs. */
export const SHARED_KINDS = Object.freeze({
    predicate: {
        prefix: SHARED.predicateWord,
        keywords: PREDICATE_KEYWORDS,
        rows: TriggerPredicateRows(),
        idKey: PREDICATE_KEY,
        unknownMessage: MESSAGES.unknownPredicate,
        unwordedReason: REASONS.unwordedPredicate,
    },
    effect: {
        prefix: SHARED.effectWord,
        keywords: EFFECT_KEYWORDS,
        rows: TriggerEffectRows(),
        idKey: NAMES.op,
        unknownMessage: MESSAGES.unknownEffect,
        unwordedReason: REASONS.unwordedEffect,
    },
});

function rowOf(kind, id)
{
    return kind.rows.find(row => row.id === id);
}

/** True when the text of a brace starts with the kind's prefix word. */
export function HasSharedPrefix(kind, text)
{
    return KeywordMatch(kind.prefix, text) !== null;
}

function isWritable(argument, value)
{
    if (STRUCTURE_TYPES.includes(argument.type))
    {
        return false;
    }
    const items = Array.isArray(value)
        ? value
        : [value];
    const plain = items.every(item => (
        SHARED.scalarTypes.includes(typeof item)
        && !UNSAFE_CHARS.test(String(item))
        && String(item) !== SYNTAX.empty
    ));
    const listOk = !Array.isArray(value) || argument.type === ARG_TYPES.refList;
    return plain && listOk;
}

/** What stops a node being written as a shared brace: [{ reason, field? }], empty when nothing. */
export function SharedProblems(kind, node)
{
    const row = rowOf(kind, node[kind.idKey]);
    if (!row)
    {
        return [{ reason: kind.unwordedReason }];
    }
    const known = row.arguments.map(argument => argument.name);
    const strays = Object.keys(node)
        .filter(key => key !== kind.idKey && !known.includes(key))
        .map(field => ({
            reason: REASONS.unknownField,
            field,
        }));
    const unwritable = row.arguments
        .filter(argument => node[argument.name] !== undefined)
        .filter(argument => !isWritable(argument, node[argument.name]))
        .map(argument => ({
            reason: REASONS.unwordedArgument,
            field: argument.name,
        }));
    return [...strays, ...unwritable];
}

function valueText(value)
{
    return Array.isArray(value)
        ? value.join(SHARED.listSign)
        : String(value);
}

/** The words inside the brace for a predicate leaf or a raw effect. */
export function FormatShared(kind, node)
{
    const row = rowOf(kind, node[kind.idKey]);
    const keyword = kind.keywords[node[kind.idKey]] ?? node[kind.idKey];
    const set = (row?.arguments ?? []).filter(argument => node[argument.name] !== undefined);
    const isBare = set.length === NUMS.one && set[NUMS.zero] === row.arguments[NUMS.zero];
    const pieces = set.map(argument => (
        isBare
            ? valueText(node[argument.name])
            : argument.name + SHARED.pairSign + valueText(node[argument.name])
    ));
    return [kind.prefix, keyword, ...pieces].join(SYNTAX.space);
}

function readValue(token, argument, text)
{
    if (NUMBER_TYPES.includes(argument.type))
    {
        return ParseNumber(token, text);
    }
    if (argument.type === ARG_TYPES.boolean)
    {
        if (![SHARED.trueWord, SHARED.falseWord].includes(text))
        {
            throw TextFailure.at(token, MESSAGES.badArgumentValue, text);
        }
        return text === SHARED.trueWord;
    }
    return argument.type === ARG_TYPES.refList
        ? text.split(SHARED.listSign)
        : text;
}

function longestKeyword(kind, rest)
{
    return Object.entries(kind.keywords)
        .filter(([id, keyword]) => rowOf(kind, id) && KeywordMatch(keyword, rest))
        .sort(([, first], [, second]) => second.length - first.length)[NUMS.zero];
}

function readPiece(token, row, piece, index, node)
{
    const hasPair = piece.includes(SHARED.pairSign);
    if (!hasPair && index > NUMS.zero)
    {
        throw TextFailure.at(token, MESSAGES.unknownArgument, piece);
    }
    const [name, ...valueParts] = hasPair
        ? piece.split(SHARED.pairSign)
        : [row.arguments[NUMS.zero]?.name, piece];
    const argument = row.arguments.find(candidate => candidate.name === name);
    if (!argument || STRUCTURE_TYPES.includes(argument.type))
    {
        throw TextFailure.at(token, MESSAGES.unknownArgument, name);
    }
    node[name] = readValue(token, argument, valueParts.join(SHARED.pairSign));
}

/** The predicate leaf or raw effect a brace's text says, or throws a TextFailure. */
export function ParseShared(kind, token)
{
    const rest = KeywordMatch(kind.prefix, token.text).rest;
    const found = longestKeyword(kind, rest);
    if (!found)
    {
        throw TextFailure.at(token, kind.unknownMessage, rest);
    }
    const [id, keyword] = found;
    const row = rowOf(kind, id);
    const node = { [kind.idKey]: id };
    const pieces = KeywordMatch(keyword, rest).rest.split(SYNTAX.space).filter(Boolean);
    pieces.forEach((piece, index) => readPiece(token, row, piece, index, node));
    const missing = row.arguments.find(argument => (
        argument.required && node[argument.name] === undefined
    ));
    if (missing)
    {
        throw TextFailure.at(token, MESSAGES.neededArgument, missing.name);
    }
    return node;
}
