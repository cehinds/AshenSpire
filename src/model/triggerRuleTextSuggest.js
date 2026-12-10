// src/model/triggerRuleTextSuggest.js — the keywords that fit after a { in the sentence, chosen
// by where the caret is: events after When, conditions after if, limits and odds after a comma,
// actions after a colon. Same contract as the formula box's suggestions. Pure.
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { triggerRuleText as TEXT } from '../content/generated/triggerRuleText.js';
import {
    EFFECT_KEYWORDS,
    EVENT_KEYWORDS as EVENTS,
    PREDICATE_KEYWORDS,
} from './triggerRuleKeywords.js';
import { SuggestActionFormula } from './actionFormula.js';

const { numbers: NUMS } = attributeTriggersConfig;
const {
    syntax: SYNTAX,
    words: WORDS,
    cardTypes: CARD_TYPES,
    conditions: CONDITIONS,
    valueConditions: VALUE_CONDITIONS,
    ops: OPS,
    opArguments: OP_ARGUMENTS,
    targets: TARGETS,
    roundings: ROUNDINGS,
    flags: FLAGS,
    kinds: KINDS,
    details: DETAILS,
    suggestions: SUGGESTIONS,
    tokens: PLACEHOLDERS,
    shared: SHARED,
    nodeKinds: NODE_KINDS,
} = TEXT;

const SEPARATORS = [
    SYNTAX.clauseSeparator,
    SYNTAX.actionStart,
    SYNTAX.actionSeparator,
];

function entryFor(kind, key, label, insert)
{
    return {
        kind,
        key,
        label,
        insert,
        detail: DETAILS[kind],
        matches: [label],
    };
}

function closed(kind, key, label)
{
    return entryFor(kind, key, label, SYNTAX.braceOpen + label + SYNTAX.braceClose);
}

function open(kind, key, label)
{
    return entryFor(kind, key, label, SYNTAX.braceOpen + label + SYNTAX.space);
}

function fromMap(kind, map)
{
    return Object.entries(map).map(([key, label]) => closed(kind, key, label));
}

function starter(kind, text, vocab)
{
    const filled = text
        .split(PLACEHOLDERS.scale)
        .join(PLACEHOLDERS.defaultScale)
        .split(PLACEHOLDERS.attribute)
        .join(vocab.attribute.shortLabel);
    return closed(kind, filled, filled);
}

function sharedEntries(kind, prefix, keywords)
{
    return Object.entries(keywords)
        .map(([id, keyword]) => open(kind, id, prefix + SYNTAX.space + keyword));
}

function conditionEntries(vocab)
{
    return [
        ...fromMap(KINDS.condition, CARD_TYPES),
        ...VALUE_CONDITIONS.map(field => open(KINDS.condition, field, CONDITIONS[field])),
        ...SUGGESTIONS.comparisons.map(text => starter(KINDS.condition, text, vocab)),
        closed(KINDS.condition, CONDITIONS.never, CONDITIONS.never),
        ...sharedEntries(KINDS.predicate, SHARED.predicateWord, PREDICATE_KEYWORDS),
    ];
}

function opEntries()
{
    const legacy = Object.entries(OPS).map(([op, label]) => (
        OP_ARGUMENTS[op]
            ? open(KINDS.op, op, label)
            : closed(KINDS.op, op, label)
    ));
    return [
        ...legacy,
        ...sharedEntries(KINDS.effect, SHARED.effectWord, EFFECT_KEYWORDS),
    ];
}

function headEntries(vocab)
{
    return [
        ...SUGGESTIONS.limitStarters.map(text => starter(KINDS.limit, text, vocab)),
        ...SUGGESTIONS.oddsStarters.map(text => starter(KINDS.odds, text, vocab)),
    ];
}

function flagEntries()
{
    return [
        ...fromMap(KINDS.flag, ROUNDINGS),
        closed(KINDS.flag, FLAGS.thisTurn, FLAGS.thisTurn),
    ];
}

function amountEntries(vocab)
{
    return SUGGESTIONS.amountStarters.map(text => starter(KINDS.amount, text, vocab));
}

function lastWordOf(segment)
{
    const words = segment.trim().split(/\s+/);
    return words[words.length - NUMS.one].toLowerCase();
}

function countBraces(segment)
{
    return segment.split(SYNTAX.braceOpen).length - NUMS.one;
}

function actionEntries(segment, vocab)
{
    if (lastWordOf(segment) === WORDS.to)
    {
        return fromMap(KINDS.target, TARGETS);
    }
    const braces = countBraces(segment);
    if (braces === NUMS.zero)
    {
        return opEntries();
    }
    return braces === NUMS.one
        ? amountEntries(vocab)
        : flagEntries();
}

// The keywords that fit the slot the text before the { leaves open.
function candidatesFor(before, vocab)
{
    const separatorIndex = Array.from(before)
        .findLastIndex(char => SEPARATORS.includes(char));
    const separator = before[separatorIndex];
    const segment = before.slice(separatorIndex + NUMS.one);
    const lowered = segment.trim().toLowerCase();
    const startsSentence = lowered === SYNTAX.empty && !separator;
    if (lowered.startsWith(WORDS.when.toLowerCase()) || startsSentence)
    {
        return fromMap(KINDS.event, EVENTS);
    }
    if (lowered.startsWith(WORDS.if.toLowerCase()))
    {
        return conditionEntries(vocab);
    }
    const inActions = separator === SYNTAX.actionStart || separator === SYNTAX.actionSeparator;
    return inActions
        ? actionEntries(segment, vocab)
        : headEntries(vocab);
}

// A node written on its own has no lead word, so its kind says which slot the caret is in.
const NODE_CANDIDATES = {
    [NODE_KINDS.when]: () => fromMap(KINDS.event, EVENTS),
    [NODE_KINDS.if]: vocab => conditionEntries(vocab),
    [NODE_KINDS.do]: (vocab, before) => actionEntries(before, vocab),
    [NODE_KINDS.limit]: vocab => SUGGESTIONS.limitStarters.map(text => starter(KINDS.limit, text, vocab)),
    [NODE_KINDS.odds]: vocab => SUGGESTIONS.oddsStarters.map(text => starter(KINDS.odds, text, vocab)),
};

function candidatesOf(before, vocab, nodeKind)
{
    return nodeKind
        ? (NODE_CANDIDATES[nodeKind]?.(vocab, before) ?? [])
        : candidatesFor(before, vocab);
}

// The text of the action the caret is in, when it is one: after the colon or a semicolon.
function actionSegmentOf(before, nodeKind)
{
    if (nodeKind)
    {
        return nodeKind === NODE_KINDS.do
            ? before
            : null;
    }
    const separatorIndex = Array.from(before)
        .findLastIndex(char => SEPARATORS.includes(char));
    const separator = before[separatorIndex];
    const inActions = separator === SYNTAX.actionStart || separator === SYNTAX.actionSeparator;
    return inActions
        ? before.slice(separatorIndex + NUMS.one)
        : null;
}

function isAmountSlot(before, nodeKind)
{
    const segment = actionSegmentOf(before, nodeKind);
    return segment !== null
        && lastWordOf(segment) !== WORDS.to
        && countBraces(segment) === NUMS.one;
}

function formulaTermEntry(item)
{
    return {
        kind: item.kind,
        key: item.key,
        label: item.label,
        insert: item.insert,
        detail: item.name ?? SYNTAX.empty,
        matches: [item.label],
    };
}

// Inside an amount's braces the caret word is a formula term, replaced on its own.
function formulaSuggestion(text, caret, openIndex, vocab)
{
    const innerStart = openIndex + SYNTAX.braceOpen.length;
    const inner = text.slice(innerStart, caret);
    const found = SuggestActionFormula(inner, inner.length, vocab.formula, true);
    return {
        word: found.word,
        start: innerStart + found.start,
        end: innerStart + found.end,
        items: found.items.map(formulaTermEntry),
    };
}

function matchRank(entry, typed)
{
    const index = entry.label.toLowerCase().indexOf(typed);
    if (index < NUMS.zero)
    {
        return null;
    }
    return index === NUMS.zero
        ? NUMS.zero
        : NUMS.one;
}

function rankedEntries(entries, typed)
{
    const lowered = typed.toLowerCase();
    const ranked = entries
        .map(entry => ({
            entry,
            rank: matchRank(entry, lowered),
        }))
        .filter(found => found.rank !== null);
    return [
        ...ranked.filter(found => found.rank === NUMS.zero),
        ...ranked.filter(found => found.rank === NUMS.one),
    ].map(found => found.entry);
}

// The range the chosen keyword replaces: from the { to the caret, or to the token's own }.
function replaceRange(text, caret, openIndex)
{
    const nextClose = text.indexOf(SYNTAX.braceClose, caret);
    const nextOpen = text.indexOf(SYNTAX.braceOpen, caret);
    const hasClose = nextClose >= NUMS.zero;
    const closesThisToken = hasClose && (nextOpen < NUMS.zero || nextClose < nextOpen);
    return {
        start: openIndex,
        end: closesThisToken
            ? nextClose + SYNTAX.braceClose.length
            : caret,
    };
}

/**
 * What could complete the keyword at the caret: { word, start, end, items }. Inside a { the list
 * opens at once and narrows as the word is typed (prefix matches first); elsewhere it opens only
 * when `force` is set (Ctrl+Space), at the caret. A `nodeKind` (see FormatRuleNode) reads the text
 * as that one part, with no lead word. Each item has kind, key, label, insert, detail.
 */
export function SuggestRuleTokens(
    text,
    caret,
    vocab,
    force = false,
    nodeKind = null,
)
{
    const openIndex = text.lastIndexOf(SYNTAX.braceOpen, caret - NUMS.one);
    const closeIndex = text.lastIndexOf(SYNTAX.braceClose, caret - NUMS.one);
    const insideBrace = openIndex >= NUMS.zero && openIndex > closeIndex;
    if (!insideBrace && !force)
    {
        return {
            word: SYNTAX.empty,
            start: caret,
            end: caret,
            items: [],
        };
    }
    const word = insideBrace
        ? text.slice(openIndex + SYNTAX.braceOpen.length, caret)
        : SYNTAX.empty;
    const range = insideBrace
        ? replaceRange(text, caret, openIndex)
        : {
            start: caret,
            end: caret,
        };
    const before = text.slice(NUMS.zero, range.start);
    const typesFormula = insideBrace
        && word.trim() !== SYNTAX.empty
        && isAmountSlot(before, nodeKind);
    if (typesFormula)
    {
        return formulaSuggestion(text, caret, openIndex, vocab);
    }
    return {
        word,
        ...range,
        items: rankedEntries(candidatesOf(before, vocab, nodeKind), word.trim()),
    };
}
