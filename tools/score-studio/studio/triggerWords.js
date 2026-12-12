// The words a card trigger reads in: its event phrase (the events vocabulary) and the once /
// per-turn tail (studioText/cardTriggers.json). Shared by the card text and the Triggers section.
import triggerConfig from './config/cardTriggers.json' with { type: 'json' };
import inspector from './workspace/config/inspector.json' with { type: 'json' };
import { ExpandCustomTags } from '../../../src/model/customTags.js';
import {
    DurationPhrase,
    JoinClauses,
    QualifierPhrase,
    RecurringSentence,
    TagFold,
} from '../engineAdapter.js';
import { ProjectEffectsLikeCard } from '../../../src/model/cardMechanicalProjection.js';
import { tokenRe } from '../../../src/model/tokens.js';
import {
    VOCAB_KINDS,
    VocabEntries,
    VocabEntry,
    VocabIdsWhere,
    VocabWords,
} from '../../../src/model/ruleVocab.js';
import { StudioText } from '../studioText.js';
import {
    CatalogueSentence,
    CatalogueTokens,
} from './workspace/inspector/triggerConditionCatalogue.js';
import { CombatStanceLabel } from './dynamicChoices.js';
import { StatusLabel } from './statusLabels.js';
import { Capitalise } from './studioCore.js';

const {
    text,
    flags,
    tagFilters,
    filterPredicates,
    advanced,
} = triggerConfig;
const {
    words,
    tokens,
    predicates,
    conditionWords,
    patterns,
    types,
} = text;
const camelBoundary = new RegExp(text.camel.pattern, text.camel.flags);
const vowelStartPattern = new RegExp(patterns.vowelStart.pattern, patterns.vowelStart.flags);
const FULL_CHANCE_PCT = advanced.chance.fullPct;
const OBJECT_TYPE = types.object;
const MIN_LIMIT = triggerConfig.newTrigger.limitPerTurn;
const FULL_CHANCE_RATIO = MIN_LIMIT;
const ZERO_CHANCE = 0;
const FIRST_INDEX = 0;
const COMBINATOR_JOINERS = new Set([filterPredicates.join, filterPredicates.any]);

function path(...parts)
{
    return parts.join(text.pathSeparator);
}

function conditionWord(wordId, wordTokens)
{
    return StudioText(path(text.conditionsPath, wordId), wordTokens);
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

function polarityKey(pair, negated)
{
    return negated
        ? pair.negated
        : pair.positive;
}

function ownerTargetKey(entry, isTarget, negated)
{
    const pair = isTarget
        ? entry.target
        : entry.owner;
    return polarityKey(pair, negated);
}

function positiveLimit(value)
{
    return Number.isInteger(value) && value >= MIN_LIMIT
        ? value
        : null;
}

function combatLimitText(combatLimit)
{
    return combatLimit === MIN_LIMIT
        ? DurationPhrase(words.once)
        : DurationPhrase(words.limitPerCombat, { [tokens.count]: combatLimit });
}

function turnLimitText(turnLimit)
{
    return turnLimit === MIN_LIMIT
        ? DurationPhrase(words.oncePerTurn)
        : DurationPhrase(words.limitPerTurn, { [tokens.count]: turnLimit });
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
    return vowelStartPattern.test(String(word || text.noArea))
        ? conditionWord(conditionWords.articleVowel)
        : conditionWord(conditionWords.articleConsonant);
}

function statusConditionPhrase(inner, negated)
{
    const isTarget = inner.of === predicates.targetOwner;
    const status = StatusLabel(inner.status);
    const min = Number.isInteger(inner.atLeast) && inner.atLeast > filterPredicates.atLeastMin
        ? conditionWord(conditionWords.atLeast, { [tokens.count]: inner.atLeast })
        : text.noArea;
    const key = ownerTargetKey(conditionWords.status, isTarget, negated);
    return conditionWord(key, {
        [tokens.min]: min,
        [tokens.status]: status,
    });
}

function hpConditionPhrase(inner, negated)
{
    const subjectKey = inner.of === predicates.targetOwner
        ? conditionWords.targetHpSubject
        : conditionWords.ownerHpSubject;
    return conditionWord(polarityKey(conditionWords.hpBelowPct, negated), {
        [tokens.subject]: conditionWord(subjectKey),
        [tokens.pct]: inner.pct,
    });
}

function cardTypeConditionPhrase(inner, negated)
{
    const type = Capitalise(inner.type);
    return conditionWord(polarityKey(conditionWords.cardTypeIs, negated), {
        [tokens.article]: articleFor(type),
        [tokens.type]: type,
    });
}

function nonTagConditionPhrase(inner, negated)
{
    if (!inner || typeof inner !== OBJECT_TYPE)
    {
        return text.noArea;
    }
    if (inner.p === predicates.hasStatus && inner.status)
    {
        return statusConditionPhrase(inner, negated);
    }
    if (inner.p === predicates.inStance && inner.stance)
    {
        return conditionWord(polarityKey(conditionWords.stance, negated), {
            [tokens.stance]: CombatStanceLabel(inner.stance),
        });
    }
    if (inner.p === predicates.hpBelowPct && Number.isFinite(inner.pct))
    {
        return hpConditionPhrase(inner, negated);
    }
    if (inner.p === predicates.everyNthCardThisCombat && Number.isFinite(inner.n))
    {
        return conditionWord(polarityKey(conditionWords.everyNth, negated), {
            [tokens.interval]: inner.n,
        });
    }
    if (inner.p === predicates.hasBlock)
    {
        const isTarget = inner.of === predicates.targetOwner;
        return conditionWord(ownerTargetKey(conditionWords.block, isTarget, negated));
    }
    if (inner.p === predicates.cardTypeIs && inner.type)
    {
        return cardTypeConditionPhrase(inner, negated);
    }
    const catalogueSentence = CatalogueSentence(inner);
    if (catalogueSentence !== undefined)
    {
        return negated
            ? conditionWord(conditionWords.notGeneric, { [tokens.vocab]: catalogueSentence })
            : catalogueSentence;
    }
    const simpleEntry = conditionWords.simple[inner.p];
    if (simpleEntry)
    {
        return conditionWord(polarityKey(simpleEntry, negated));
    }
    const vocab = VocabWords(VOCAB_KINDS.conditions, inner.p);
    if (!vocab)
    {
        return text.noArea;
    }
    return negated
        ? conditionWord(conditionWords.notGeneric, { [tokens.vocab]: vocab })
        : vocab;
}

function tagFilterClause(kind, inner, negated)
{
    const phrase = sentenceWord(
        text.filterWords[kind],
        { [tokens.tag]: inner.tag },
    );
    return negated
        ? phrase.replace(sentenceWord(words.tagNegateFrom), sentenceWord(words.tagNegateTo))
        : phrase;
}

function amountOf(effect)
{
    return effect.op === inspector.effects.statusOp
        ? effect.stacks
        : effect.amount;
}

function shownAmount(effect)
{
    return Number.isFinite(amountOf(effect))
        ? amountOf(effect)
        : text.defaultAmount;
}

// An effect with its own number written out, for text with no token list behind it.
function literalClause(effect, clauseOf)
{
    return clauseOf(effect, text.noArea).replace(tokenRe(), shownAmount(effect));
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

/** The condition vocabulary's readable phrase for a predicate id, or undefined. */
export function ConditionVocabWords(predicateId)
{
    return VocabWords(VOCAB_KINDS.conditions, predicateId);
}

/** The phrase that follows "When" for an engine event id; an id with no entry reads as words. */
export function TriggerEventPhrase(eventId)
{
    return VocabWords(VOCAB_KINDS.events, eventId) ?? splitIdWords(eventId);
}

/** Effective per-combat limit of a trigger (number >= 1), or null when unlimited. */
export function EffectiveCombatLimit(trigger)
{
    const numeric = positiveLimit(trigger?.[flags.perCombat]);
    if (trigger?.[flags.once] && numeric !== null)
    {
        return Math.min(MIN_LIMIT, numeric);
    }
    if (numeric !== null)
    {
        return numeric;
    }
    return trigger?.[flags.once]
        ? MIN_LIMIT
        : null;
}

/** Effective per-turn limit of a trigger (number >= 1), or null when unlimited. */
export function EffectiveTurnLimit(trigger)
{
    return positiveLimit(trigger?.[flags.perTurn]);
}

/** The phrase that opens a trigger's sentence ("once per turn"), never contradictory limits. */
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
        return turnLimit === MIN_LIMIT
            ? DurationPhrase(words.oncePerTurnMaxCombat, { [tokens.combat]: combatLimit })
            : DurationPhrase(words.limitPerTurnMaxCombat, {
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

/** Top-level predicate combinator of a trigger's `if`: 'any' or 'all'. */
export function IfCombinator(trigger)
{
    return trigger?.if?.p === filterPredicates.any
        ? filterPredicates.any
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
    const inner = predicate?.[filterPredicates.notInner];
    if (predicate?.p === filterPredicates.not && inner && typeof inner === OBJECT_TYPE)
    {
        return {
            negated: true,
            inner,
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
    if (!inner || typeof inner !== OBJECT_TYPE)
    {
        return undefined;
    }
    return Object.keys(tagFilters).find((kind) => (
        tagFilters[kind].p === inner.p
        && (tagFilters[kind].of ?? inner.of) === inner.of
    ));
}

function ifPhrase(inner, negated)
{
    const tagKind = TagFilterKind(inner);
    return tagKind === undefined
        ? nonTagConditionPhrase(inner, negated)
        : tagFilterClause(tagKind, inner, negated);
}

function qualifierTokens(inner)
{
    const catalogueTokens = CatalogueTokens(inner);
    if (catalogueTokens)
    {
        return catalogueTokens;
    }
    return { [tokens.tag]: inner.tag };
}

function qualifierPhrase(eventId, inner, negated, combinator)
{
    if (negated || combinator !== filterPredicates.join)
    {
        return undefined;
    }
    return QualifierPhrase(inner.p, eventId, qualifierTokens(inner));
}

/**
 * A trigger's conditions split by how they read: qualifiers fold into the event, the rest
 * trail the effect. The event's own preset condition is skipped.
 */
export function TriggerConditionParts(trigger, fold = null)
{
    const combinator = IfCombinator(trigger);
    const parts = {
        qualifiers: [],
        ifClauses: [],
        ifJoin: combinator,
    };
    IfPredicates(trigger)
        .filter((predicate) => !isEventPresetPredicate(trigger, predicate))
        .forEach((predicate) =>
        {
            const { negated, inner } = UnwrapPredicate(predicate);
            if (fold && inner === fold.predicate)
            {
                return;
            }
            const qualifier = qualifierPhrase(trigger.on, inner, negated, combinator);
            if (qualifier)
            {
                parts.qualifiers.push(qualifier);
                return;
            }
            const clause = ifPhrase(inner, negated);
            if (clause)
            {
                parts.ifClauses.push(clause);
            }
        });
    return parts;
}

/** The words of a trigger's trailing conditions, without the "if"; empty for none. */
export function TriggerFilterWords(trigger)
{
    const { ifClauses, ifJoin } = TriggerConditionParts(trigger);
    return JoinClauses(ifClauses, ifJoin);
}

/** The tag a trigger already says for a card ({chain}), or null; see the grammar's foldTags. */
export function TriggerFold(def, trigger)
{
    const plain = IfPredicates(trigger)
        .map(UnwrapPredicate)
        .filter(({ negated }) => !negated)
        .map(({ inner }) => inner);

    return TagFold(def.tags, trigger.on, plain);
}

/** A trigger's sentence from its event, conditions, chance, effect clauses, limit and prefix. */
export function TriggerSentence(trigger, effectClauses, prefix = text.noArea, fold = null)
{
    const hasChance = Number.isFinite(trigger?.chance)
        && trigger.chance > ZERO_CHANCE
        && trigger.chance < FULL_CHANCE_RATIO;
    return RecurringSentence({
        prefix,
        fold,
        eventId: trigger.on,
        eventWords: TriggerEventPhrase(trigger.on),
        ...TriggerConditionParts(trigger, fold),
        duration: TriggerLimitWords(trigger),
        effects: effectClauses,
        chancePct: hasChance
            ? Math.round(trigger.chance * FULL_CHANCE_PCT)
            : undefined,
    });
}

// A trigger the card itself carries has its numbers bound as tokens (the card's token list
// counts them); a custom tag's trigger keeps its own numbers.
function triggerClauses(def, trigger, clauseOf, bind)
{
    const projected = ProjectEffectsLikeCard(def, trigger.do || []);
    if (!bind || !(def.triggers || []).includes(trigger))
    {
        // Trigger actions keep literal amounts. Only a formula needs card projection.
        return projected.map((effect, index) =>
        {
            const authored = trigger.do[index];
            return literalClause(Number.isFinite(amountOf(authored)) ? authored : effect, clauseOf);
        });
    }
    const numbered = bind(projected.map((effect) => clauseOf(effect, text.noArea)));

    // A number that is a formula has no token value to bind, so it stays written out.
    return numbered.map((clause, index) => Number.isFinite(amountOf(trigger.do[index]))
        ? clause
        : clause.replace(tokenRe(), shownAmount(projected[index])));
}

/**
 * One sentence per trigger a card carries, its own and its custom tags'.
 * @param {Function|null} bind Numbers a trigger's clause tokens after the card's own; none keeps
 *   each number written out.
 */
export function TriggerSentences(def, clauseOf, prefix = text.noArea, fold = null, bind = null)
{
    return (ExpandCustomTags(def).triggers || []).map((trigger, index) =>
    {
        const effectClauses = triggerClauses(def, trigger, clauseOf, bind);
        return TriggerSentence(
            trigger,
            effectClauses,
            index === FIRST_INDEX
                ? prefix
                : text.noArea,
            index === FIRST_INDEX
                ? fold
                : null,
        );
    });
}
