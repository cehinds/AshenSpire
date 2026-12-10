// src/model/triggerRuleTextFormat.js — writes a triggered rule as one sentence with {keywords}:
// "When {Card Played}, if {Spell} and {MGT ≥ 3}, {1 per turn}, {50%}: {Gain Block} {1×MGT} to
// {Self}." Writes the canonical form, so ParseRuleText reads it back as that form.
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { triggerRuleText as TEXT } from '../content/generated/triggerRuleText.js';
import { IsRawEffectAction, RuleWhenNames } from './triggerRuleForms.js';
import { FormatShared, SHARED_KINDS } from './triggerRuleTextShared.js';
import { EVENT_KEYWORDS as EVENTS } from './triggerRuleKeywords.js';
import { NormalizeTriggerRule } from './triggerRuleTextForm.js';

const {
    combinators: COMBINATORS,
    predicateKey: { key: PREDICATE_KEY },
    numbers: NUMS,
} = attributeTriggersConfig;
const {
    syntax: SYNTAX,
    words: WORDS,
    cardTypes: CARD_TYPES,
    conditions: CONDITIONS,
    ops: OPS,
    opArguments: OP_ARGUMENTS,
    targets: TARGETS,
    limitWords: LIMIT_WORDS,
    roundings: ROUNDINGS,
    flags: FLAGS,
} = TEXT;

const [AT_LEAST_SIGN] = SYNTAX.atLeastSigns;
const [AT_MOST_SIGN] = SYNTAX.atMostSigns;
const [MULTIPLY_SIGN] = SYNTAX.multiplySigns;
const CLAUSE_JOIN = SYNTAX.clauseSeparator + SYNTAX.space;
const ACTION_JOIN = SYNTAX.actionSeparator + SYNTAX.space;
const ACTION_HEAD = SYNTAX.actionStart + SYNTAX.space;

function joinWords(...words)
{
    return words.join(SYNTAX.space);
}

function spaced(word)
{
    return [
        SYNTAX.space,
        word,
        SYNTAX.space,
    ].join(SYNTAX.empty);
}

const OR_JOIN = spaced(WORDS.or);
const AND_JOIN = spaced(WORDS.and);

// A } or \ inside the words is written after a \ so it cannot end the brace early.
function escapeText(content)
{
    return Array.from(String(content))
        .map(char => (
            char === SYNTAX.braceClose || char === SYNTAX.escape
                ? SYNTAX.escape + char
                : char
        ))
        .join(SYNTAX.empty);
}

function brace(content)
{
    return SYNTAX.braceOpen + escapeText(content) + SYNTAX.braceClose;
}

function group(content)
{
    return SYNTAX.groupOpen + content + SYNTAX.groupClose;
}

function optionalItems(isPresent, items)
{
    return isPresent
        ? items
        : [];
}

function whenText(when)
{
    const keywords = RuleWhenNames(when).map(name => brace(EVENTS[name] ?? name));
    return joinWords(WORDS.when, keywords.join(OR_JOIN));
}

function comparisonOf(sign)
{
    return (value, vocab) => joinWords(vocab.attribute.shortLabel, sign, value);
}

function valueOf(keyword)
{
    return value => joinWords(keyword, value);
}

const LEAF_WRITERS = {
    minAttribute: comparisonOf(AT_LEAST_SIGN),
    maxAttribute: comparisonOf(AT_MOST_SIGN),
    maxHpPct: value => joinWords(CONDITIONS.hp, AT_MOST_SIGN, value + SYNTAX.percent),
    cardType: value => CARD_TYPES[value] ?? joinWords(CONDITIONS.cardType, value),
    cardTag: valueOf(CONDITIONS.cardTag),
    school: valueOf(CONDITIONS.school),
    hasStatus: valueOf(CONDITIONS.hasStatus),
};

function isCompound(node)
{
    return Array.isArray(node[COMBINATORS.all]) || Array.isArray(node[COMBINATORS.any]);
}

function allText(parts, vocab)
{
    return parts
        .map(part => (
            Array.isArray(part[COMBINATORS.any])
                ? group(conditionText(part, vocab))
                : conditionText(part, vocab)
        ))
        .join(AND_JOIN);
}

function anyText(parts, vocab)
{
    return parts.length === NUMS.zero
        ? brace(CONDITIONS.never)
        : parts.map(part => conditionText(part, vocab)).join(OR_JOIN);
}

function notText(child, vocab)
{
    const childText = conditionText(child, vocab);
    return joinWords(
        WORDS.not,
        isCompound(child)
            ? group(childText)
            : childText,
    );
}

function conditionText(node, vocab)
{
    if (Array.isArray(node[COMBINATORS.all]))
    {
        return allText(node[COMBINATORS.all], vocab);
    }
    if (Array.isArray(node[COMBINATORS.any]))
    {
        return anyText(node[COMBINATORS.any], vocab);
    }
    if (node[COMBINATORS.not])
    {
        return notText(node[COMBINATORS.not], vocab);
    }
    if (Object.hasOwn(node, PREDICATE_KEY))
    {
        return brace(FormatShared(SHARED_KINDS.predicate, node));
    }
    const [[key, value]] = Object.entries(node);
    return brace(LEAF_WRITERS[key](value, vocab));
}

function limitText(limit)
{
    return brace(joinWords(limit.max, WORDS.per, LIMIT_WORDS[limit.per]));
}

function oddsText(odds)
{
    return brace(odds.pct + SYNTAX.percent);
}

function pieceLead(index, isNegative)
{
    if (index === NUMS.zero)
    {
        return isNegative
            ? SYNTAX.minus
            : SYNTAX.empty;
    }
    return isNegative
        ? SYNTAX.minusJoin
        : SYNTAX.plusJoin;
}

function signedPieces(pieces)
{
    return pieces
        .map((piece, index) => pieceLead(index, piece.value < NUMS.zero)
            + piece.text(Math.abs(piece.value)))
        .join(SYNTAX.empty);
}

function amountText(action, vocab)
{
    const showFlat = action.flat !== NUMS.zero || !action.scaleByAttribute;
    const flatPiece = {
        value: action.flat,
        text: magnitude => String(magnitude),
    };
    const scalePiece = {
        value: action.scale,
        text: magnitude => String(magnitude) + MULTIPLY_SIGN + vocab.attribute.shortLabel,
    };
    return signedPieces([
        ...optionalItems(showFlat, [flatPiece]),
        ...optionalItems(action.scaleByAttribute, [scalePiece]),
    ]);
}

function opText(action)
{
    const argumentField = OP_ARGUMENTS[action.op];
    const opWord = OPS[action.op] ?? action.op;
    return brace(
        argumentField && action[argumentField]
            ? joinWords(opWord, action[argumentField])
            : opWord,
    );
}

function actionText(action, vocab)
{
    if (IsRawEffectAction(action))
    {
        return brace(FormatShared(SHARED_KINDS.effect, action));
    }
    const options = [
        ...optionalItems(action.rounding, [brace(ROUNDINGS[action.rounding] ?? action.rounding)]),
        ...optionalItems(action.thisTurn, [brace(FLAGS.thisTurn)]),
        ...optionalItems(action.target, [
            WORDS.to,
            brace(TARGETS[action.target] ?? action.target),
        ]),
    ];
    return joinWords(opText(action), brace(amountText(action, vocab)), ...options);
}

function headText(clauses, vocab)
{
    const condition = clauses.if
        ? joinWords(WORDS.if, conditionText(clauses.if, vocab))
        : SYNTAX.empty;
    return [
        ...optionalItems(clauses.when, [whenText(clauses.when)]),
        ...optionalItems(clauses.if, [condition]),
        ...(clauses.limits ?? []).map(limitText),
        ...(clauses.odds ?? []).map(oddsText),
    ].join(CLAUSE_JOIN);
}

/** The rule as one sentence; a rule with nothing to say is the empty string. */
export function FormatRuleText(rule, vocab)
{
    const clauses = NormalizeTriggerRule(rule);
    const head = headText(clauses, vocab);
    const actions = (clauses.do ?? []).map(action => actionText(action, vocab));
    if (head === SYNTAX.empty && actions.length === NUMS.zero)
    {
        return SYNTAX.empty;
    }
    const tail = actions.length === NUMS.zero
        ? SYNTAX.empty
        : ACTION_HEAD + actions.join(ACTION_JOIN);
    return head + tail + SYNTAX.sentenceEnd;
}
