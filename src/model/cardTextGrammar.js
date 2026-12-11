// The one place a card's rule text is assembled from its parts: prefix tag, duration, event,
// qualifier conditions, effect and trailing condition. The words and shapes are in
// cardTextGrammar.json; the game and Studio read them through here.
import { FillTemplate } from './textTemplate.js';
import shippedGrammar from './cardTextGrammar.json' with { type: 'json' };

const FIRST = 0;
const REST = 1;
const NONE = '';
const LAST_STEP = 1;
const FORM_QUALIFIER = 'qualifier';
const FORM_IF = 'if';
const JOIN_OR = 'or';
const SENTINEL = '\u0001';
const BLANK = Object.freeze({ missing: NONE });

let activeGrammar = shippedGrammar;

/** Swaps the grammar the readers use (Studio does this as its wording is edited); none restores it. */
export function SetCardTextGrammar(grammar = shippedGrammar)
{
    activeGrammar = grammar;
}

/** The grammar in use now. */
export function CardTextGrammar()
{
    return activeGrammar;
}

function fill(template, tokens)
{
    return FillTemplate(template, tokens, BLANK);
}

function upperFirst(text)
{
    return text.slice(FIRST, REST).toUpperCase() + text.slice(REST);
}

function lowerFirst(text)
{
    return text.slice(FIRST, REST).toLowerCase() + text.slice(REST);
}

function withoutSentenceEnd(text, grammar)
{
    const end = grammar.parts.sentenceEnd;

    return text.endsWith(end)
        ? text.slice(FIRST, -end.length)
        : text;
}

function joinList(items, grammar)
{
    if (items.length <= REST)
    {
        return items.join(NONE);
    }
    const head = items.slice(FIRST, -LAST_STEP).join(grammar.parts.effectBetween);

    return head + grammar.parts.effectLast + items.at(-LAST_STEP);
}

function effectText(parts, grammar)
{
    const effects = parts.effects
        .map((effect) => withoutSentenceEnd(effect, grammar))
        .map(lowerFirst);
    const joined = joinList(effects, grammar);
    const chance = parts.chancePct;

    return chance
        ? fill(grammar.parts.chance, { pct: chance, effect: joined })
        : joined;
}

function whenText(parts, grammar)
{
    const event = EventPhrase(parts.eventId, parts.eventWords, grammar);
    const qualifiers = (parts.qualifiers ?? [])
        .map((text) => fill(grammar.parts.qualifier, { text }));

    return event + qualifiers.join(NONE);
}

function ifText(parts, grammar)
{
    const clauses = parts.ifClauses ?? [];
    if (!clauses.length)
    {
        return NONE;
    }

    return fill(grammar.parts.if, { clauses: JoinClauses(clauses, parts.ifJoin, grammar) });
}

function durationText(parts, grammar)
{
    return parts.duration
        ? fill(grammar.parts.duration, { text: parts.duration })
        : NONE;
}

// The capital goes on the first word after the prefix, wherever the template puts the prefix.
function sentence(template, tokens, prefixText = NONE)
{
    const filled = fill(template, {
        ...tokens,
        prefix: SENTINEL,
    });
    const [before, ...rest] = filled.split(SENTINEL);
    if (!rest.length)
    {
        return upperFirst(before);
    }
    const after = rest.join(NONE);

    return before
        ? upperFirst(before) + prefixText + after
        : prefixText + upperFirst(after);
}

/** The label a card's tags earn ("Power"), or '' for none. */
export function PrefixLabel(tags, grammar = activeGrammar)
{
    const held = new Set(tags ?? []);
    const found = Object.keys(grammar.prefix.tags).find((tag) => held.has(tag));

    return found
        ? grammar.prefix.tags[found]
        : NONE;
}

/** Every prefix the grammar prints, such as "Power: ", for readers that must recognise one. */
export function PrefixTexts(grammar = activeGrammar)
{
    return Object.values(grammar.prefix.tags)
        .map((label) => fill(grammar.prefix.format, { label }));
}

/** The text with its tag prefix in front; unchanged when the card earns none or has no text. */
export function WithPrefix(tags, text, grammar = activeGrammar)
{
    const label = PrefixLabel(tags, grammar);
    if (!label || !text)
    {
        return text;
    }

    return fill(grammar.prefix.format, { label }) + text;
}

/** Splits a leading prefix off a line: { prefix: 'Power: ', rest } or { prefix: '', rest }. */
export function SplitPrefix(text, grammar = activeGrammar)
{
    const prefix = PrefixTexts(grammar).find((candidate) => text.startsWith(candidate)) ?? NONE;

    return {
        prefix,
        rest: text.slice(prefix.length),
    };
}

/** The lower-case phrase an event reads as; an event with no entry reads from its words. */
export function EventPhrase(eventId, eventWords, grammar = activeGrammar)
{
    return grammar.events.phrases[eventId]
        ?? fill(grammar.events.eventDefault, { words: eventWords ?? eventId });
}

/** The phrase of a frequency ("once per turn"); `id` is a key of the durations. */
export function DurationPhrase(id, tokens, grammar = activeGrammar)
{
    return fill(grammar.durations[id], tokens);
}

/** 'qualifier' or 'if': which way a condition reads, by its predicate id. */
export function ConditionForm(conditionId, grammar = activeGrammar)
{
    return grammar.conditions[conditionId]?.form ?? FORM_IF;
}

/**
 * The words that fold a condition into an event, or undefined when it must read as an "if".
 * @param {string} conditionId The predicate id.
 * @param {string} eventId The trigger's event.
 * @param {object} tokens What the phrase's {tokens} read.
 * @param {object} grammar The grammar.
 * @returns {string | undefined} The phrase.
 */
export function QualifierPhrase(
    conditionId,
    eventId,
    tokens,
    grammar = activeGrammar,
)
{
    if (ConditionForm(conditionId, grammar) !== FORM_QUALIFIER)
    {
        return undefined;
    }
    const phrase = grammar.conditions[conditionId].qualifier?.[eventId];

    return phrase === undefined
        ? undefined
        : fill(phrase, tokens);
}

/** Joins condition clauses with "and" (the default) or "or". */
export function JoinClauses(clauses, join, grammar = activeGrammar)
{
    return clauses.join(
        join === JOIN_OR
            ? grammar.parts.joinOr
            : grammar.parts.joinAnd,
    );
}

/**
 * A trigger sentence: "Once per turn, at the end of your turn, gain 1 Block if you are in Defend."
 * @param {object} parts eventId, eventWords, qualifiers, ifClauses, ifJoin, duration, effects, chancePct.
 * @param {object} grammar The grammar.
 * @returns {string} The sentence with its capital and full stop.
 */
export function RecurringSentence(parts, grammar = activeGrammar)
{
    return sentence(
        grammar.templates.recurring,
        {
            duration: durationText(parts, grammar),
            when: whenText(parts, grammar),
            effect: effectText(parts, grammar),
            if: ifText(parts, grammar),
        },
        parts.prefix,
    );
}

/** A sentence for an effect with no trigger: "Gain 1 MP." */
export function OnceSentence(parts, grammar = activeGrammar)
{
    return sentence(
        grammar.templates.once,
        {
            effect: effectText(parts, grammar),
            if: ifText(parts, grammar),
        },
        parts.prefix,
    );
}
