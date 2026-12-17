// The one place a card's rule text is assembled from its parts: prefix tag, duration, event,
// qualifier conditions, effect and trailing condition. It reads the shared lists and does not
// own any: event phrases (`when`) and condition forms (`form`, `qualifier`) sit on the rule
// vocabulary entries, the prefix label on the tag tree, and the sentence shapes in
// the card text settings (cards.json, balanceCardText).
import { balanceCardText, nodes } from './effectConfig.js';
import { FillTemplate } from './textTemplate.js';
import { VOCAB_KINDS, VocabEntry } from './ruleVocab.js';
import { StanceField, TagTokenName, TextTokenEntry } from './cardTextTokens.js';

const FIRST = 0;
const REST = 1;
const NONE = '';
const LAST_STEP = 1;
const NOT_FOUND = -1;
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

/** The card wording in force: the shipped one, or the one Studio is editing. */
export function CardWordingSettings()
{
    return settings();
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

// A tag as written in text, led by a stance token when one is given ("{attack} {chain}").
function tagLead(tag, stance)
{
    const token = tokenOf(TagTokenName(tag));

    return stance
        ? fill(settings().tokens.stanceFormat, {
            stance: tokenOf(stance),
            tag: token,
        })
        : token;
}

// The keyword line for these tags: "Power, Attack Chain" and the break that ends it;
// `stances` names the stance a tag is led by.
function keywordLineOf(tags, stances = {})
{
    const { keywordLine } = settings();
    const keywords = tags
        .map((tag) => tagLead(tag, stances[tag]))
        .join(keywordLine.separator);

    return fill(keywordLine.format, { keywords }) + keywordLine.blockBreak;
}

// Each way the folded tags can be led: none by a stance, or any by one.
function stanceVariants(foldedTags)
{
    const { sentinel } = codes();
    let variants = [{}];
    for (const tag of foldedTags)
    {
        variants = variants.concat(variants.map((variant) => ({ ...variant, [tag]: sentinel })));
    }

    return variants;
}

// Every keyword line the prefix tags can print, as the pieces around a stance token, so that
// a line is read whole whatever stance a folded tag is led by.
function keywordLinePieces()
{
    const folded = (tag) => Boolean(settings().foldTags?.[tag]);
    const anyStance = tokenOf(codes().sentinel);
    let subsets = [[]];
    for (const tag of settings().prefixTags)
    {
        subsets = subsets.concat(subsets.map((subset) => [...subset, tag]));
    }

    return subsets
        .filter((subset) => subset.length)
        .flatMap((subset) => stanceVariants(subset.filter(folded))
            .map((stances) => keywordLineOf(subset, stances).split(anyStance)));
}

// How much of the text the pieces read, with a token of any name between them; -1 for none.
function readPieces(text, pieces)
{
    const [open, close] = tokenOf(codes().sentinel).split(codes().sentinel);
    let at = FIRST;
    for (const [index, piece] of pieces.entries())
    {
        if (!text.startsWith(piece, at))
        {
            return NOT_FOUND;
        }
        at += piece.length;
        if (index === pieces.length - LAST_STEP)
        {
            continue;
        }
        const closing = text.startsWith(open, at)
            ? text.indexOf(close, at + open.length)
            : NOT_FOUND;
        if (closing === NOT_FOUND)
        {
            return NOT_FOUND;
        }
        at = closing + close.length;
    }

    return at;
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
 * The keyword line a card's tags earn as printed ("{power}, {chain}" and a break), or '' for none.
 * @param {string[]} tags The card's tags.
 * @param {string[]} skip Tags the sentence says itself (a folded tag).
 * @param {object} stances The stance a tag is led by, by tag id ("Attack Chain").
 */
export function PrefixText(tags, skip = [], stances = {})
{
    const printed = heldPrefixTags(tags).filter((tag) => !skip.includes(tag));

    return printed.length
        ? keywordLineOf(printed, stances)
        : NONE;
}

function remindersShown(cardType)
{
    const { show, fill, fills } = settings().reminder;

    return fill !== fills.never && (show.byCardType?.[cardType] ?? show.default);
}

// The characters a block prints: a token is counted by its name, without its marks.
function printedLength(text)
{
    const [open, close] = tokenOf(codes().sentinel).split(codes().sentinel);

    return text.split(open).join(NONE).split(close).join(NONE).length;
}

function linesOf(text, charsPerLine)
{
    return Math.ceil(printedLength(text) / charsPerLine);
}

/** The most lines a face may take with its reminder, or null when the reminder is not by room. */
export function ReminderLineBudget()
{
    const { fill, fills, maxLines } = settings().reminder;

    return fill === fills.whenRoom
        ? maxLines
        : null;
}

/**
 * Whether a face keeps its reminder lines: always, never, or only when the keyword line, the
 * ability and the reminder together take no more than reminder.maxLines lines.
 * @param {string[]} blocks The keyword line and each ability line, as plain text.
 * @param {string[]} reminders Each reminder line, as plain text.
 * @param {boolean} measured True where the face is measured after it is drawn (the fit then
 *   drops a reminder that goes over); the character estimate is the fallback where it is not.
 */
export function KeepReminders(blocks, reminders, measured = false)
{
    const { fill, fills, maxLines, charsPerLine } = settings().reminder;
    if (fill !== fills.whenRoom)
    {
        return fill === fills.always;
    }
    if (measured)
    {
        return true;
    }
    const lines = [...blocks, ...reminders]
        .reduce((total, text) => total + linesOf(text, charsPerLine), FIRST);

    return lines <= maxLines;
}

/**
 * The reminder lines a card's keywords earn, each after a break, or '' for none.
 * @param {string[]} tags The card's tags.
 * @param {string} cardType The card's type, which may switch reminders off or on.
 */
export function ReminderText(tags, cardType)
{
    const { reminder, keywordLine } = settings();
    if (!remindersShown(cardType))
    {
        return NONE;
    }
    const lines = heldPrefixTags(tags)
        .map((tag) => reminder.texts[tag])
        .filter(Boolean)
        .map((text) => keywordLine.blockBreak + fill(reminder.format, { text }));

    return lines.join(NONE);
}

/** The text with its tag prefix in front; unchanged when the card earns none or has no text. */
export function WithPrefix(tags, text)
{
    return text
        ? PrefixText(tags) + text
        : text;
}

/** Splits the keyword line off a text: { prefix: '{power}\n', rest } or { prefix: '', rest }. */
export function SplitPrefix(text)
{
    const reads = keywordLinePieces().map((pieces) => readPieces(text, pieces));
    const longest = Math.max(FIRST, ...reads);
    const prefix = text.slice(FIRST, longest);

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

function foldedInKeywordLine()
{
    const { foldPlacement, foldPlacements } = settings().keywordLine;

    return foldPlacement === foldPlacements.keyword;
}

function foldTemplate(rule)
{
    return foldedInKeywordLine()
        ? rule?.keywordTemplate
        : rule?.template;
}

/**
 * What a folded tag changes in the keyword line: the tag it leaves to the sentence and the
 * stance it is led by there. Where it goes is the wording's keywordLine.foldPlacement.
 * @param {{tag: string, stance: string}|null} fold The folded tag, or none.
 * @returns {{skip: string[], stances: object}} The PrefixText arguments.
 */
export function FoldKeywordParts(fold)
{
    if (!fold)
    {
        return { skip: [], stances: {} };
    }

    return foldedInKeywordLine()
        ? { skip: [], stances: { [fold.tag]: fold.stance || undefined } }
        : { skip: [fold.tag], stances: {} };
}

/**
 * A trigger sentence: "Once per turn, at the end of your turn, gain 1 Block if you are in Defend."
 * @param {object} parts prefix, fold ({tag, stance} of a tag that says its trigger), eventId,
 *   eventWords, qualifiers, ifClauses, ifJoin, duration, effects, chancePct.
 * @returns {string} The sentence with its capital and full stop.
 */
export function RecurringSentence(parts)
{
    const rule = settings().foldTags?.[parts.fold?.tag];
    const foldTokens = rule
        ? {
            lead: tagLead(parts.fold.tag, parts.fold.stance),
            stancePlural: stancePlural(parts.fold.stance, rule),
        }
        : {};

    return sentence(
        foldTemplate(rule) ?? settings().templates.recurring,
        {
            ...foldTokens,
            duration: durationText(parts),
            when: whenText(parts),
            effect: rule?.capitalEffect
                ? upperFirst(effectText(parts))
                : effectText(parts),
            if: ifText(parts),
        },
        parts.prefix,
        !rule,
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

// "Attacks" from the stance's name and the plural format, unless its list row words it itself;
// a fold limited to no stance reads the rule's own word.
function stancePlural(stance, rule)
{
    if (!stance)
    {
        return rule.anyPlural;
    }

    return StanceField(stance, rule.pluralField)
        ?? fill(rule.pluralFormat, { label: TextTokenEntry(stance)?.label ?? stance });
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

/**
 * Takes a text apart into the blocks the face prints on their own lines.
 * @param {string} text A card's text, tokens or html.
 * @returns {{keyword: string, body: string, reminders: string[]}} The keyword line (no break),
 *   the ability lines between, and each reminder line.
 */
export function SplitFaceBlocks(text)
{
    const { reminder, keywordLine } = settings();
    const { blockBreak } = keywordLine;
    const [opening, closing] = fill(reminder.format, { text: codes().sentinel })
        .split(codes().sentinel);
    const { prefix, rest } = SplitPrefix(text);
    const reminders = [];
    let body = rest;
    let at = body.lastIndexOf(blockBreak);
    while (at >= FIRST)
    {
        const line = body.slice(at + blockBreak.length);
        if (!line.startsWith(opening) || !line.endsWith(closing))
        {
            break;
        }
        reminders.unshift(line);
        body = body.slice(FIRST, at);
        at = body.lastIndexOf(blockBreak);
    }

    return {
        keyword: prefix.slice(FIRST, prefix.length - (prefix ? blockBreak.length : FIRST)),
        body,
        reminders,
    };
}

/** The text with each block break read as the words' own pause, for labels and plain readers. */
export function PlainBlockBreaks(text)
{
    const { blockBreak, plainBreak } = settings().keywordLine;

    return text.split(blockBreak).join(plainBreak);
}
