// The words a card trigger reads in: its event phrase (the events vocabulary) and the once /
// per-turn tail (studioText/cardTriggers.json). Shared by the card text and the Triggers section.
import triggerConfig from './config/cardTriggers.json' with { type: 'json' };
import inspector from './workspace/config/inspector.json' with { type: 'json' };
import { ExpandCustomTags } from '../../../src/model/customTags.js';
import { ProjectEffectsLikeCard } from '../../../src/model/cardMechanicalProjection.js';
import { tokenRe } from '../../../src/model/tokens.js';
import { StudioText } from '../studioText.js';
import {
    VOCAB_KINDS,
    VocabEntries,
    VocabEntry,
    VocabIdsWhere,
    VocabWords,
} from '../../../src/model/ruleVocab.js';

const { text, flags, tagFilters, filterPredicates } = triggerConfig;
const { words, tokens } = text;
const camelBoundary = new RegExp(text.camel.pattern, text.camel.flags);

function path(...parts)
{
    return parts.join(text.pathSeparator);
}

function sentenceWord(wordId, wordTokens)
{
    return StudioText(path(text.sentencePath, wordId), wordTokens);
}

function splitIdWords(eventId)
{
    return String(eventId)
        .replace(camelBoundary, text.camel.replacement)
        .toLowerCase();
}

/** The events vocabulary's entries, so Studio files read them through this one door. */
export function EventVocabEntries()
{
    return VocabEntries(VOCAB_KINDS.events);
}

/** The card `if` preset an event carries in the events vocabulary, or undefined. */
export function EventCardPreset(eventId)
{
    return VocabEntry(VOCAB_KINDS.events, eventId)?.cardIf;
}

/** The action ids whose vocabulary entry sets the flag at `flagPath` to `value`. */
export function ActionIdsWithFlag(flagPath, value)
{
    return VocabIdsWhere(VOCAB_KINDS.actions, flagPath, value);
}

/** The phrase that follows "When" for an engine event id; an id with no entry reads as words. */
export function TriggerEventPhrase(eventId)
{
    return VocabWords(VOCAB_KINDS.events, eventId) ?? splitIdWords(eventId);
}

/** The words that close a trigger's sentence: once per combat, per-turn limit; empty for neither. */
export function TriggerLimitWords(trigger)
{
    const closing = [];
    if (trigger[flags.once])
    {
        closing.push(sentenceWord(words.once));
    }
    if (trigger[flags.perTurn] != null)
    {
        closing.push(sentenceWord(words.limitPerTurn, { [tokens.count]: trigger[flags.perTurn] }));
    }
    return closing.join(sentenceWord(words.joiner));
}

/** The predicates a trigger's `if` holds: one predicate, or the parts of an all. */
export function IfPredicates(trigger)
{
    const condition = trigger.if;
    if (!condition)
    {
        return [];
    }
    return condition.p === filterPredicates.join
        ? condition[filterPredicates.list]
        : [condition];
}

/** The filter kind (card, target) a predicate is, or undefined when it is no tag filter. */
export function TagFilterKind(predicate)
{
    return Object.keys(tagFilters).find((kind) => (
        tagFilters[kind].p === predicate.p
        && (tagFilters[kind].of ?? predicate.of) === predicate.of
    ));
}

/** The words for a trigger's tag filters, each led by the joiner; empty for none. */
export function TriggerFilterWords(trigger)
{
    return IfPredicates(trigger)
        .map((predicate) => [TagFilterKind(predicate), predicate])
        .filter(([kind]) => kind !== undefined)
        .map(([kind, predicate]) => sentenceWord(
            text.filterWords[kind],
            { [tokens.tag]: predicate.tag },
        ))
        .join(text.noArea);
}

/** A trigger's sentence from its event words and its already-written effect clauses. */
export function TriggerSentence(trigger, effectsText)
{
    const sentence = sentenceWord(
        words.when,
        {
            [tokens.event]: TriggerEventPhrase(trigger.on),
            [tokens.filters]: TriggerFilterWords(trigger),
            [tokens.effects]: effectsText,
        },
    );
    return [
        sentence,
        TriggerLimitWords(trigger),
    ].filter(Boolean).join(sentenceWord(words.joiner));
}

// A trigger's effects read with their own numbers, since the card's tokens bind to its effects.
function literalClause(effect, clauseOf)
{
    const value = effect.op === inspector.effects.statusOp
        ? effect.stacks
        : effect.amount;
    const shown = Number.isFinite(value)
        ? value
        : text.defaultAmount;
    return clauseOf(effect, text.noArea).replace(tokenRe(), shown);
}

/** One sentence per trigger a card carries, its own and its custom tags'; clauseOf(effect, area) is the effect text builder's clause. */
export function TriggerSentences(def, clauseOf)
{
    const joiner = sentenceWord(words.joiner);
    return (ExpandCustomTags(def).triggers || []).map((trigger) =>
    {
        const effectsText = ProjectEffectsLikeCard(def, trigger.do || [])
            .map((effect) => literalClause(effect, clauseOf))
            .join(joiner);
        return TriggerSentence(trigger, effectsText);
    });
}
