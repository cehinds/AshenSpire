// The words a card trigger reads in: its event phrase (the events vocabulary) and the once /
// per-turn tail (studioText/cardTriggers.json). Shared by the card text and the Triggers section.
import triggerConfig from './config/cardTriggers.json' with { type: 'json' };
import inspector from './workspace/config/inspector.json' with { type: 'json' };
import { ExpandCustomTags } from '../../../src/model/customTags.js';
import { ProjectEffectsLikeCard } from '../../../src/model/cardMechanicalProjection.js';
import { tokenRe } from '../../../src/model/tokens.js';
import { StudioText } from '../studioText.js';
import { StanceLabel } from './dynamicChoices.js';
import { StatusLabel } from './statusLabels.js';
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

function positiveLimit(value)
{
    return Number.isInteger(value) && value >= 1
        ? value
        : null;
}

/** Effective per-combat limit of a trigger (number >= 1), or null when unlimited. */
export function EffectiveCombatLimit(trigger)
{
    const numeric = positiveLimit(trigger?.[flags.perCombat]);
    if (trigger?.[flags.once] && numeric !== null)
    {
        return Math.min(1, numeric);
    }
    if (numeric !== null)
    {
        return numeric;
    }
    return trigger?.[flags.once]
        ? 1
        : null;
}

/** Effective per-turn limit of a trigger (number >= 1), or null when unlimited. */
export function EffectiveTurnLimit(trigger)
{
    return positiveLimit(trigger?.[flags.perTurn]);
}

function combatLimitText(combatLimit)
{
    return combatLimit === 1
        ? sentenceWord(words.once)
        : sentenceWord(words.limitPerCombat, { [tokens.count]: combatLimit });
}

function turnLimitText(turnLimit)
{
    return turnLimit === 1
        ? sentenceWord(words.oncePerTurn)
        : sentenceWord(words.limitPerTurn, { [tokens.count]: turnLimit });
}

/** The words that close a trigger's sentence, never emitting contradictory limits. */
export function TriggerLimitWords(trigger)
{
    const combatLimit = EffectiveCombatLimit(trigger);
    const turnLimit = EffectiveTurnLimit(trigger);
    if (combatLimit !== null && turnLimit !== null)
    {
        if (combatLimit <= turnLimit)
        {
            return combatLimitText(combatLimit);
        }
        return turnLimit === 1
            ? sentenceWord(words.oncePerTurnMaxCombat, { [tokens.combat]: combatLimit })
            : sentenceWord(words.limitPerTurnMaxCombat, {
                [tokens.turn]: turnLimit,
                [tokens.combat]: combatLimit,
            });
    }
    if (combatLimit !== null)
    {
        return combatLimitText(combatLimit);
    }
    if (turnLimit !== null)
    {
        return turnLimitText(turnLimit);
    }
    return text.noArea;
}

const COMBINATOR_JOINERS = new Set([filterPredicates.join, 'any']);

/** Top-level predicate combinator of a trigger's `if`: 'any' or 'all'. */
export function IfCombinator(trigger)
{
    return trigger?.if?.p === 'any'
        ? 'any'
        : filterPredicates.join;
}

/** The predicates a trigger's `if` holds: one predicate, or the parts of an all/any. */
export function IfPredicates(trigger)
{
    const condition = trigger?.if;
    if (!condition)
    {
        return [];
    }
    return COMBINATOR_JOINERS.has(condition.p) && Array.isArray(condition[filterPredicates.list])
        ? condition[filterPredicates.list]
        : [condition];
}

/** Unwraps a `{ p: 'not', pred }` predicate into `{ negated, inner }`. */
export function UnwrapPredicate(predicate)
{
    if (predicate?.p === 'not' && predicate.pred && typeof predicate.pred === 'object')
    {
        return {
            negated: true,
            inner: predicate.pred,
        };
    }
    return {
        negated: false,
        inner: predicate,
    };
}

/** The filter kind (card, target) a predicate is, or undefined when it is no tag filter. */
export function TagFilterKind(predicate)
{
    const { inner } = UnwrapPredicate(predicate);
    if (!inner || typeof inner !== 'object')
    {
        return undefined;
    }
    return Object.keys(tagFilters).find((kind) => (
        tagFilters[kind].p === inner.p
        && (tagFilters[kind].of ?? inner.of) === inner.of
    ));
}

function presetPredicatesOf(eventId)
{
    const preset = EventCardPreset(eventId);
    if (!preset)
    {
        return [];
    }
    return COMBINATOR_JOINERS.has(preset.p) && Array.isArray(preset[filterPredicates.list])
        ? preset[filterPredicates.list]
        : [preset];
}

function isEventPresetPredicate(trigger, predicate)
{
    const serialized = JSON.stringify(predicate);
    return presetPredicatesOf(trigger?.on).some((preset) => JSON.stringify(preset) === serialized);
}

function articleFor(word)
{
    return /^[aeiou]/i.test(String(word || ''))
        ? 'an'
        : 'a';
}

function nonTagConditionPhrase(inner, negated)
{
    if (!inner || typeof inner !== 'object')
    {
        return '';
    }
    if (inner.p === 'hasStatus' && inner.status)
    {
        const isTarget = inner.of === 'target';
        const statusName = StatusLabel(inner.status);
        const minText = Number.isInteger(inner.atLeast) && inner.atLeast > 1
            ? `at least ${inner.atLeast} `
            : '';
        if (isTarget)
        {
            return negated
                ? `the target does not have ${minText}${statusName}`
                : `the target has ${minText}${statusName}`;
        }
        return negated
            ? `you do not have ${minText}${statusName}`
            : `you have ${minText}${statusName}`;
    }
    if (inner.p === 'inStance' && inner.stance)
    {
        const stance = StanceLabel(inner.stance);
        return negated
            ? `you are not in ${stance} stance`
            : `you are in ${stance} stance`;
    }
    if (inner.p === 'hpBelowPct' && Number.isFinite(inner.pct))
    {
        const subject = inner.of === 'target' ? 'target HP' : 'your HP';
        return negated
            ? `${subject} is above ${inner.pct}%`
            : `${subject} is ${inner.pct}% or below`;
    }
    if (inner.p === 'everyNthCardThisCombat' && Number.isFinite(inner.n))
    {
        return negated
            ? `not every ${inner.n} cards played`
            : `every ${inner.n} cards played`;
    }
    if (inner.p === 'firstCardThisTurn')
    {
        return negated
            ? 'it is not your first card this turn'
            : 'it is your first card this turn';
    }
    if (inner.p === 'firstAttackThisCombat')
    {
        return negated
            ? 'it is not your first attack this combat'
            : 'it is your first attack this combat';
    }
    if (inner.p === 'hasBlock')
    {
        const isTarget = inner.of === 'target';
        if (isTarget)
        {
            return negated ? 'the target has no Block' : 'the target has Block';
        }
        return negated ? 'you have no Block' : 'you have Block';
    }
    if (inner.p === 'cardTypeIs' && inner.type)
    {
        const typeWord = inner.type[0].toUpperCase() + inner.type.slice(1);
        return negated
            ? `the card is not ${articleFor(typeWord)} ${typeWord}`
            : `the card is ${articleFor(typeWord)} ${typeWord}`;
    }
    if (inner.p === 'cardTargetsAllEnemies')
    {
        return negated
            ? 'the card does not target all enemies'
            : 'the card targets all enemies';
    }
    const vocab = VocabWords(VOCAB_KINDS.conditions, inner.p);
    if (!vocab)
    {
        return '';
    }
    return negated
        ? `not (${vocab})`
        : vocab;
}

function tagFilterClause(kind, inner, negated)
{
    const phrase = sentenceWord(
        text.filterWords[kind],
        { [tokens.tag]: inner.tag },
    );
    return negated
        ? phrase.replace(' is tagged ', ' is not tagged ')
        : phrase;
}

/** The words for a trigger's conditions and tag filters; empty for none (skipping event presets). */
export function TriggerFilterWords(trigger)
{
    const visible = IfPredicates(trigger).filter((predicate) => !isEventPresetPredicate(trigger, predicate));
    if (!visible.length)
    {
        return text.noArea;
    }
    const combinator = IfCombinator(trigger);
    const allTagFilters = combinator === filterPredicates.join
        && visible.every((predicate) => TagFilterKind(predicate) !== undefined);
    if (allTagFilters)
    {
        return visible
            .map((predicate) =>
            {
                const { negated, inner } = UnwrapPredicate(predicate);
                return tagFilterClause(TagFilterKind(inner), inner, negated);
            })
            .join(text.noArea);
    }
    const parts = visible
        .map((predicate) =>
        {
            const { negated, inner } = UnwrapPredicate(predicate);
            const tagKind = TagFilterKind(inner);
            if (tagKind !== undefined)
            {
                const full = tagFilterClause(tagKind, inner, negated);
                return full.replace(/^,\s*if\s+/i, '');
            }
            return nonTagConditionPhrase(inner, negated);
        })
        .filter(Boolean);
    if (!parts.length)
    {
        return text.noArea;
    }
    const glue = combinator === 'any'
        ? ' or '
        : ' and ';
    return `, if ${parts.join(glue)}`;
}

/** A trigger's sentence from its event words, conditions, chance, effects, and limit. */
export function TriggerSentence(trigger, effectsText)
{
    const hasChance = Number.isFinite(trigger?.chance) && trigger.chance > 0 && trigger.chance < 1;
    const chanceEffects = hasChance
        ? `${Math.round(trigger.chance * 100)}% chance: ${effectsText}`
        : effectsText;
    const sentence = sentenceWord(
        words.when,
        {
            [tokens.event]: TriggerEventPhrase(trigger.on),
            [tokens.filters]: TriggerFilterWords(trigger),
            [tokens.effects]: chanceEffects,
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
