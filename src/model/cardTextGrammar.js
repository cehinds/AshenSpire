// The one place a card's rule text is assembled from its parts: prefix tag, duration, event,
// qualifier conditions, effect and trailing condition. It reads the shared lists and does not
// own any: event phrases (`when`) and condition forms (`form`, `qualifier`) sit on the rule
// vocabulary entries, the prefix label on the tag tree, and the sentence shapes in
// the card text settings (cards.json, balanceCardText).
import { balanceCardText, nodes } from './effectConfig.js';
import { FillTemplate } from './textTemplate.js';
import { VOCAB_KINDS, VocabEntry } from './ruleVocab.js';

const FIRST = 0;
const REST = 1;
const NONE = '';
const LAST_STEP = 1;
const FORM_QUALIFIER = 'qualifier';
const FORM_IF = 'if';
const JOIN_ANY = 'any';
const SENTINEL = '\u0001';
const BLANK = Object.freeze({ missing: NONE });

let wording = {};

/**
 * Swaps lists in for the shipped ones while Studio edits them; none restores the shipped lists.
 * @param {object} lists Any of `settings` (balanceCardText), `events` and `conditions`
 *   (vocabulary entries by id).
 */
export function SetCardTextWording(lists = {})
{
    wording = lists;
}

function settings()
{
    return wording.settings ?? balanceCardText;
}

function vocabEntry(kind, id)
{
    return wording[kind]?.[id] ?? VocabEntry(kind, id);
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

function withoutSentenceEnd(text)
{
    const end = settings().parts.sentenceEnd;

    return text.endsWith(end)
        ? text.slice(FIRST, -end.length)
        : text;
}

function joinList(items)
{
    const { parts } = settings();
    if (items.length <= REST)
    {
        return items.join(NONE);
    }
    const head = items.slice(FIRST, -LAST_STEP).join(parts.effectBetween);

    return head + parts.effectLast + items.at(-LAST_STEP);
}

function effectText(parts)
{
    const effects = parts.effects
        .map(withoutSentenceEnd)
        .map(lowerFirst);
    const joined = joinList(effects);
    const chance = parts.chancePct;

    return chance
        ? fill(settings().parts.chance, { pct: chance, effect: joined })
        : joined;
}

function whenText(parts)
{
    const event = EventPhrase(parts.eventId, parts.eventWords);
    const qualifiers = (parts.qualifiers ?? [])
        .map((text) => fill(settings().parts.qualifier, { text }));

    return event + qualifiers.join(NONE);
}

function ifText(parts)
{
    const clauses = parts.ifClauses ?? [];
    if (!clauses.length)
    {
        return NONE;
    }

    return fill(settings().parts.if, { clauses: JoinClauses(clauses, parts.ifJoin) });
}

function durationText(parts)
{
    return parts.duration
        ? fill(settings().parts.duration, { text: parts.duration })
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

function tagLabel(tag)
{
    return nodes.find((node) => node.id === tag)?.label ?? tag;
}

/** The label a card's tags earn from the listed prefix tags ("Power"), or '' for none. */
export function PrefixLabel(tags)
{
    const held = new Set(tags ?? []);
    const found = settings().prefixTags.find((tag) => held.has(tag));

    return found
        ? tagLabel(found)
        : NONE;
}

function prefixTextOf(label)
{
    return fill(settings().prefixFormat, { label });
}

/** Every prefix the card text can start with, such as "Power: ", for readers that must spot one. */
export function PrefixTexts()
{
    return settings().prefixTags.map((tag) => prefixTextOf(tagLabel(tag)));
}

/** The prefix a card's tags earn as printed ("Power: "), or '' for none. */
export function PrefixText(tags)
{
    const label = PrefixLabel(tags);

    return label
        ? prefixTextOf(label)
        : NONE;
}

/** The text with its tag prefix in front; unchanged when the card earns none or has no text. */
export function WithPrefix(tags, text)
{
    return text
        ? PrefixText(tags) + text
        : text;
}

/** Splits a leading prefix off a line: { prefix: 'Power: ', rest } or { prefix: '', rest }. */
export function SplitPrefix(text)
{
    const prefix = PrefixTexts().find((candidate) => text.startsWith(candidate)) ?? NONE;

    return {
        prefix,
        rest: text.slice(prefix.length),
    };
}

/** The lower-case phrase an event reads as; an event with no `when` reads from its words. */
export function EventPhrase(eventId, eventWords)
{
    return vocabEntry(VOCAB_KINDS.events, eventId)?.when
        ?? fill(settings().eventDefault, { words: eventWords ?? eventId });
}

/** The phrase of a frequency ("once per turn"); `id` is a key of balanceCardText.durations. */
export function DurationPhrase(id, tokens)
{
    return fill(settings().durations[id], tokens);
}

/** 'qualifier' or 'if': which way a condition reads, by its predicate id. */
export function ConditionForm(conditionId)
{
    return vocabEntry(VOCAB_KINDS.conditions, conditionId)?.form ?? FORM_IF;
}

/**
 * The words that fold a condition into an event, or undefined when it must read as an "if".
 * @param {string} conditionId The predicate id.
 * @param {string} eventId The trigger's event.
 * @param {object} tokens What the phrase's {tokens} read.
 * @returns {string | undefined} The phrase.
 */
export function QualifierPhrase(conditionId, eventId, tokens)
{
    if (ConditionForm(conditionId) !== FORM_QUALIFIER)
    {
        return undefined;
    }
    const phrase = vocabEntry(VOCAB_KINDS.conditions, conditionId).qualifier?.[eventId];

    return phrase === undefined
        ? undefined
        : fill(phrase, tokens);
}

/** Joins condition clauses with "and" (the default) or "or" when `join` is "any". */
export function JoinClauses(clauses, join)
{
    const { parts } = settings();

    return clauses.join(
        join === JOIN_ANY
            ? parts.joinOr
            : parts.joinAnd,
    );
}

/**
 * A trigger sentence: "Once per turn, at the end of your turn, gain 1 Block if you are in Defend."
 * @param {object} parts prefix, eventId, eventWords, qualifiers, ifClauses, ifJoin, duration,
 *   effects, chancePct.
 * @returns {string} The sentence with its capital and full stop.
 */
export function RecurringSentence(parts)
{
    return sentence(
        settings().templates.recurring,
        {
            duration: durationText(parts),
            when: whenText(parts),
            effect: effectText(parts),
            if: ifText(parts),
        },
        parts.prefix,
    );
}

/** A sentence for an effect with no trigger: "Gain 1 MP." */
export function OnceSentence(parts)
{
    return sentence(
        settings().templates.once,
        {
            effect: effectText(parts),
            if: ifText(parts),
        },
        parts.prefix,
    );
}
