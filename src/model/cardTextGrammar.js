// The one place a card's rule text is assembled from its parts: prefix tag, duration, event,
// qualifier conditions, effect and trailing condition. It reads the shared lists and does not
// own any: event phrases (`when`) and condition forms (`form`, `qualifier`) sit on the rule
// vocabulary entries, the prefix label on the tag tree, and the sentence shapes in
// the card text settings (cards.json, balanceCardText).
import { balanceCardText, nodes } from './effectConfig.js';
import { FillTemplate } from './textTemplate.js';
import { VOCAB_KINDS, VocabEntry } from './ruleVocab.js';
import { TagTokenName } from './cardTextTokens.js';

const FIRST = 0;
const REST = 1;
const NONE = '';
const LAST_STEP = 1;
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

function codes()
{
    return settings().codes;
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

// The capital goes on the first word after the prefix, wherever the template puts the prefix;
// a sentence that follows a tag token which says its trigger stays lower case.
function sentence(template, tokens, prefixText = NONE, capital = true)
{
    const filled = fill(template, {
        ...tokens,
        prefix: codes().sentinel,
    });
    const [before, ...rest] = filled.split(codes().sentinel);
    const cased = capital
        ? upperFirst
        : (text) => text;
    if (!rest.length)
    {
        return cased(before);
    }
    const after = rest.join(NONE);

    return before
        ? cased(before) + prefixText + after
        : prefixText + cased(after);
}

function tagLabel(tag)
{
    return nodes.find((node) => node.id === tag)?.label ?? tag;
}

function tokenOf(name)
{
    return fill(settings().tokens.tokenFormat, { name });
}

function heldPrefixTags(tags)
{
    const held = new Set(tags ?? []);

    return settings().prefixTags.filter((tag) => held.has(tag));
}

// A tag prints as its token, led by a stance token when the card's condition names one.
function prefixTextOf(tag, stance)
{
    const token = tokenOf(TagTokenName(tag));
    const label = stance
        ? fill(settings().tokens.stanceFormat, {
            stance: tokenOf(stance),
            tag: token,
        })
        : token;

    return fill(settings().prefixFormat, { label });
}

/** The label of the first prefix tag a card has ("Power"), or '' for none. */
export function PrefixLabel(tags)
{
    const [found] = heldPrefixTags(tags);

    return found
        ? tagLabel(found)
        : NONE;
}

/**
 * The prefix a card's tags earn as printed ("{power}: {chain}: "), or '' for none.
 * @param {string[]} tags The card's tags.
 * @param {object} stances Tag id to the stance id its condition is limited to.
 */
export function PrefixText(tags, stances = {})
{
    return heldPrefixTags(tags)
        .map((tag) => prefixTextOf(tag, stances[tag]))
        .join(NONE);
}

/** The text with its tag prefix in front; unchanged when the card earns none or has no text. */
export function WithPrefix(tags, text)
{
    return text
        ? PrefixText(tags) + text
        : text;
}

// A prefix as printed: an optional stance token, then the tag's own prefix.
function leadingPrefix(text)
{
    for (const tag of settings().prefixTags)
    {
        const prefix = prefixTextOf(tag);
        const at = text.indexOf(prefix);
        const lead = text.slice(FIRST, Math.max(at, FIRST));
        if (at === FIRST || (at > FIRST && isStanceLead(lead)))
        {
            return text.slice(FIRST, at + prefix.length);
        }
    }

    return NONE;
}

// One token and the separator after it: what is left once the token's text is taken out.
function isStanceLead(lead)
{
    return FillTemplate(lead, {}, { resolve: () => NONE }) === settings().tokens.stanceSeparator;
}

/** Splits leading prefixes off a line: { prefix: '{power}: ', rest } or { prefix: '', rest }. */
export function SplitPrefix(text)
{
    let prefix = NONE;
    let step = leadingPrefix(text);
    while (step)
    {
        prefix += step;
        step = leadingPrefix(text.slice(prefix.length));
    }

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
    return vocabEntry(VOCAB_KINDS.conditions, conditionId)?.form ?? codes().formIf;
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
    if (ConditionForm(conditionId) !== codes().formQualifier)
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
        join === codes().joinAny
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
        parts.folded
            ? settings().templates.folded
            : settings().templates.recurring,
        {
            duration: durationText(parts),
            when: whenText(parts),
            effect: effectText(parts),
            if: ifText(parts),
        },
        parts.prefix,
        !parts.folded,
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

function foldMatches(rule, eventId, predicate)
{
    return eventId === rule.event
        && predicate.p === rule.condition
        && Object.keys(predicate).every((field) => rule.allowedFields.includes(field));
}

/**
 * The tag a card's trigger already says, such as {chain} for a run of one stance, or null.
 * @param {string[]} tags The card's tags.
 * @param {string} eventId The trigger's event.
 * @param {object[]} predicates The trigger's conditions that are not negated.
 * @returns {{tag: string, predicate: object, stance: string}|null} The tag, the condition it
 *   replaces and the stance the condition is limited to ('' for any).
 */
export function TagFold(tags, eventId, predicates)
{
    const held = new Set(tags ?? []);
    const rules = Object.entries(settings().foldTags ?? {})
        .filter(([tag]) => held.has(tag));
    for (const [tag, rule] of rules)
    {
        const predicate = predicates.find((candidate) => foldMatches(rule, eventId, candidate));
        if (predicate)
        {
            return {
                tag,
                predicate,
                stance: predicate[rule.stanceField] ?? NONE,
            };
        }
    }

    return null;
}
