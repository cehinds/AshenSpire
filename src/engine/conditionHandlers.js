// src/engine/conditionHandlers.js — the engine's table of condition handlers (SPEC §3.6).
// The conditions vocabulary (the game package's rules/vocab/conditions.json) names each handler
// by id; triggers.js checks every entry against this table at load. A handler reads state and
// answers true or false; it never changes anything.
//
// handler(ctx, predicate, pctx, evaluate) where pctx is the evaluation context of the gated
// trigger or effect ({ owner?, source?, target?, card?, meta?, event? }) and evaluate(ctx,
// predicate, pctx) runs a nested condition.
//
// Headless: no document/window/localStorage/timers.

import { activeCombatStances, statusStacksWithStance } from './concurrentStances.js';
import { HoldsManeuver } from '../model/stanceTriangle.js';
import { actorRangeKey, rangePairKey } from '../model/combatEngagement.js';
import { RANGES } from '../model/combatRanges.js';
import { abilityMetric, priorAbilityEntity } from './abilityRiders.js';
import { PileHolders, ReadValueSource, ValueEntity } from './valueSources.js';
import { CompareNumbers } from '../model/compareOperators.js';
import { PILES } from '../model/schemas.js';
import { conditionMacroTrees } from '../model/ruleVocab.js';
import { ChainLength } from './playChain.js';
import { EffectsDeep } from '../model/composeChoices.js';
import { balanceCombatRules } from '../model/effectConfig.js';

const NO_BLOCK = 0;

const MIN_CHAIN_RUN = 1;

const COMBAT_STANCE_ALIASES = Object.freeze({ prepared: 'casting', defense: 'defend' });
const IDLE_STANCE = 'idle';
const NEUTRAL_MANEUVER = 'neutral';
const PREPARED_MANEUVER = 'prepared';
const CASTING_STANCE = 'casting';
const ALL_ENEMIES = 'allEnemies';
const DEFAULT_ENTITY_OF = 'target';
const CURRENT_SNAPSHOT = 'current';
const EXPLICIT_DISCARD_REASONS = Object.freeze(['effect', 'chosen', 'random']);
const CLASS_LEDGER_PREFIX = 'class:';
const PERCENT = 100;
const DEFAULT_AT_LEAST = 1;
const MANA_RESOURCE = 'mana';
const MANA_SPENT_FIELD = 'manaSpent';
const STAMINA_SPENT_FIELD = 'staminaSpent';
const FIRST_ORDINAL = 1;

/**
 * The context every condition handler sees. A trigger's own gate carries the firing event and its
 * card; an effect's gate carries them in the queued action's meta. Lifting them to the top here,
 * once, means no handler needs to know which level it runs at.
 */
export function NormalizeConditionContext(pctx)
{
    const event = pctx.event ?? pctx.meta?.event;
    const selfCard = pctx.selfCard ?? pctx.meta?.selfCard;
    // An effect's queued action names its trigger's owner as source, so it stands in for the
    // event's source only when there is no event; an event without one has no source.
    const sourceFallback = event === undefined
        ? pctx.source
        : undefined;
    const unchanged = event === pctx.event
        && selfCard === pctx.selfCard
        && sourceFallback === pctx.sourceFallback;
    if (unchanged)
    {
        return pctx;
    }
    return {
        ...pctx,
        event,
        selfCard,
        sourceFallback,
    };
}

/**
 * The skill ledger a gate reads for `owner`: in co-op the seat that owns the carrier (its own
 * copy of run.skills), else the combat's: the active seat's in co-op, the one player's in solo.
 */
function ledgerFor(ctx, owner)
{
    const namesSeats = ctx.players instanceof Map && typeof ctx.playerIdForEntity === 'function';
    if (owner && namesSeats)
    {
        const seatId = ctx.playerIdForEntity(owner);
        const seat = seatId
            ? ctx.players.get(seatId)
            : null;
        if (seat && seat.skills)
        {
            return seat.skills;
        }
    }
    return ctx.skills;
}

/** The entity a predicate's `of` names. */
function resolveOf(ctx, pctx, of)
{
    const eventField = balanceCombatRules.eventTargets[of];
    if (eventField)
    {
        const entityId = pctx.event?.[eventField];
        return [ctx.player, ...ctx.enemies].find(entity => entity.id === entityId) || null;
    }
    switch (of)
    {
        case 'player':
            return ctx.player;
        case 'self':
            return pctx.source || pctx.owner || ctx.player;
        case 'owner':
            return pctx.owner || pctx.source || null;
        case 'enemy':
        case 'target':
            return pctx.target || null;
        default:
            throw new Error(
                `Predicate 'of' ref '${of}' is not resolvable (use self/owner/player/enemy/target/attacker)`,
            );
    }
}

/**
 * Whether `entity` holds `stance`: a class stance id, or a combat stance (attack, smash, sweep,
 * counter, defend, casting/prepared, staggered). `idle` is no combat stance at all; the
 * `neutral` placeholder counts as none.
 */
function entityInStance(ctx, entity, stance)
{
    if (!entity)
    {
        return false;
    }
    // A card preview's view of an enemy whose intent is not read hides its stance: unknown is no
    // stance at all, Idle included.
    if (entity.combatStanceUnknown)
    {
        return entity.stanceId === stance;
    }
    const combatStances = activeCombatStances(ctx, entity)
        .filter((row) => row?.maneuver && row.maneuver !== NEUTRAL_MANEUVER);
    if (stance === IDLE_STANCE)
    {
        return combatStances.length === 0;
    }
    const wanted = COMBAT_STANCE_ALIASES[stance] || stance;
    const rowMatches = (row) => HoldsManeuver(ctx, row, wanted)
        || HoldsManeuver(ctx, row, stance)
        || (row.maneuver === PREPARED_MANEUVER && wanted === CASTING_STANCE);
    return entity.stanceId === stance || combatStances.some(rowMatches);
}

/**
 * The engagement band (0 melee, 1 reach, 2 ranged) between two opposing combatants, or -1
 * without both. A fight without range mechanics (no range state, or range turned off) has no
 * distance: every pair is melee.
 */
function engagedBand(ctx, from, to)
{
    if (!from || !to)
    {
        return -1;
    }
    if (!ctx.rangeState?.policy?.enabled)
    {
        return 0;
    }
    const pairKey = rangePairKey(actorRangeKey(ctx, from), actorRangeKey(ctx, to));
    const band = ctx.rangeState.engagements?.[pairKey];
    return Number.isInteger(band)
        ? band
        : 0;
}

// An enemy's tags come from its definition; other entities carry none.
function entityTagsOf(ctx, entity)
{
    const definition = entity?.enemyId
        ? ctx.registries.enemies.get(entity.enemyId)
        : null;
    return definition?.tags || [];
}

function actingOwner(ctx, pctx)
{
    return pctx.owner || pctx.source || ctx.player;
}

// The entity a predicate reads, from the state before the play or event when it asks for that.
function readEntity(ctx, pred, pctx, entity)
{
    return pred.snapshot
        ? priorAbilityEntity(ctx, entity, pctx.meta || pctx.event)
        : entity;
}

function turnMetric(ctx, pred, pctx)
{
    const owner = actingOwner(ctx, pctx);
    const cardId = pred.cardId === 'event'
        ? pctx.event?.cardId || pctx.card?.cardId
        : pred.cardId;
    const before = pred.snapshot === CURRENT_SNAPSHOT
        ? undefined
        : pctx.meta?.abilityBefore || pctx.event?.abilityBefore;
    const value = abilityMetric(owner, { ...pred, cardId }, before);
    return (pred.atLeast === undefined || value >= pred.atLeast)
        && (pred.atMost === undefined || value <= pred.atMost);
}

function chargeAvailable(ctx, pred, pctx)
{
    return !!actingOwner(ctx, pctx)?.abilityRiders?.charges?.[pred.key];
}

function eventChargeConsumed(ctx, pred, pctx)
{
    return pctx.event?.type === 'cardChargeConsumed' && pctx.event.keys?.includes(pred.key);
}

function eventDiscardExplicit(ctx, pred, pctx)
{
    return pctx.event?.type === 'cardDiscarded'
        && pctx.event.explicit === true
        && EXPLICIT_DISCARD_REASONS.includes(pctx.event.reason);
}

function enemyKilledWithStatus(ctx, pred, pctx)
{
    const status = pctx.event?.targetStatusesBefore?.[pred.status];
    const amount = status?.meter?.value ?? status?.stacks ?? 0;
    return pctx.event?.type === 'enemyDied' && amount > 0;
}

function enemyNegativeStatusNew(ctx, pred, pctx)
{
    const event = pctx.event;
    const isNewEnemyStatus = event?.type === 'statusApplied'
        && event.sourceKind === 'enemy'
        && event.wasAbsent === true
        && pred.statuses.includes(event.status);
    if (!isNewEnemyStatus)
    {
        return false;
    }
    return event.targetPlayerId && ctx.playerIdForEntity
        ? event.targetPlayerId === ctx.playerIdForEntity(pctx.owner)
        : event.targetId === pctx.owner?.id;
}

function cardAbilityKindIs(ctx, pred, pctx)
{
    return (pctx.card?.abilityKind || pctx.event?.abilityKind) === pred.kind;
}

function cardTargetsAllEnemies(ctx, pred, pctx)
{
    if (pctx.card?.targetsAllEnemies != null)
    {
        return pctx.card.targetsAllEnemies;
    }
    if (pctx.event?.cardTargetsAllEnemies != null)
    {
        return pctx.event.cardTargetsAllEnemies;
    }
    const cardId = pctx.card?.cardId || pctx.event?.cardId;
    const definition = cardId && ctx.registries.cards.get(cardId);
    return EffectsDeep(definition?.effects).some(
        (effect) => effect.op === 'damage' && effect.target === ALL_ENEMIES,
    );
}

function resourcePaid(ctx, pred, pctx)
{
    const field = pred.resource === MANA_RESOURCE
        ? MANA_SPENT_FIELD
        : STAMINA_SPENT_FIELD;
    return (pctx.meta?.[field] || 0) >= (pred.amount ?? DEFAULT_AT_LEAST);
}

function inStance(ctx, pred, pctx)
{
    const current = pred.of
        ? resolveOf(ctx, pctx, pred.of)
        : ctx.player;
    const entity = pred.snapshot
        ? priorAbilityEntity(ctx, current, pctx.meta || pctx.event)
        : current;
    return entityInStance(ctx, entity, pred.stance);
}

function atRange(ctx, pred, pctx)
{
    const other = resolveOf(ctx, pctx, pred.of || DEFAULT_ENTITY_OF);
    return engagedBand(ctx, actingOwner(ctx, pctx), other) === RANGES.indexOf(pred.range);
}

function hasStatus(ctx, pred, pctx)
{
    const atLeast = pred.atLeast != null
        ? pred.atLeast
        : DEFAULT_AT_LEAST;
    if (pred.of === ALL_ENEMIES)
    {
        return ctx.enemies
            .map((entity) => readEntity(ctx, pred, pctx, entity))
            .some((entity) => entity.alive
                && statusStacksWithStance(ctx, entity, pred.status) >= atLeast);
    }
    const entity = readEntity(ctx, pred, pctx, resolveOf(ctx, pctx, pred.of));
    return entity != null && statusStacksWithStance(ctx, entity, pred.status) >= atLeast;
}

function hasBlock(ctx, pred, pctx)
{
    const entity = readEntity(ctx, pred, pctx, resolveOf(ctx, pctx, pred.of));
    return entity != null && entity.block > 0;
}

function hpBelowPct(ctx, pred, pctx)
{
    const entity = readEntity(ctx, pred, pctx, resolveOf(ctx, pctx, pred.of));
    return entity != null && entity.hp <= (entity.maxHp * pred.pct) / PERCENT;
}

// A card's own effect carries its play's ordinals in meta; a trigger reacting to the play finds
// them on the cardPlayed event, emitted after the counters move. Null outside a card play.
function playRecord(pctx)
{
    if (pctx.meta?.ordinalThisTurn != null)
    {
        return pctx.meta;
    }
    if (pctx.event?.ordinalThisTurn != null)
    {
        return pctx.event;
    }
    return null;
}

function firstCardThisTurn(ctx, pred, pctx)
{
    const record = playRecord(pctx);
    if (record)
    {
        return record.ordinalThisTurn === FIRST_ORDINAL;
    }
    return ctx.player.counters.cardsPlayedThisTurn === 0;
}

function firstAttackThisCombat(ctx, pred, pctx)
{
    const record = playRecord(pctx);
    if (record)
    {
        return record.attackOrdinal === FIRST_ORDINAL;
    }
    return ctx.player.counters.attacksPlayedThisCombat === 0;
}

// The card's own tags plus the snapshot's derived tags; `authoredTags` where the snapshot carries
// them, because a foundation carrier rewrites `tags` and the question is what the card says.
function cardCarriesTag(pctx, tag)
{
    const lists = [];
    if (pctx.card)
    {
        lists.push(pctx.card.authoredTags ?? pctx.card.tags, pctx.card.derivedTags);
    }
    else if (pctx.event)
    {
        lists.push(pctx.event.cardTags, pctx.event.derivedTags);
    }
    return lists.some((list) => Array.isArray(list) && list.includes(tag));
}

function cardTagIs(ctx, pred, pctx)
{
    return cardCarriesTag(pctx, pred.tag);
}

// Every tag of the card in question: the one being resolved, or the one the play event reports.
function playedTags(pctx)
{
    const source = pctx.card
        ? [
            pctx.card.authoredTags ?? pctx.card.tags,
            pctx.card.derivedTags,
        ]
        : [
            pctx.event?.cardTags,
            pctx.event?.derivedTags,
        ];
    return source.filter(Array.isArray).flat();
}

// The card shares a group (a tag family such as maneuver:) with the card played just before it
// this turn, optionally only the group `value`.
function chain(ctx, pred, pctx)
{
    const owner = pctx.owner || ctx.player;
    const run = ChainLength(ctx, owner, playedTags(pctx), pred.family, pred.value);
    return run >= (pred.atLeast ?? MIN_CHAIN_RUN);
}

function entityTagIs(ctx, pred, pctx)
{
    const entity = resolveOf(ctx, pctx, pred.of || DEFAULT_ENTITY_OF);
    return entityTagsOf(ctx, entity).includes(pred.tag);
}

// `card.type` and `event.cardType` are the card's kind, set where the card ref and the cardPlayed
// receipt are built; the predicate's word is compared with that, never with def.type.
function cardTypeIs(ctx, pred, pctx)
{
    if (pctx.card)
    {
        return pctx.card.type === pred.type;
    }
    return !!pctx.event && pctx.event.cardType === pred.type;
}

function eventIsAttack(ctx, pred, pctx)
{
    return !!pctx.event && pctx.event.isAttack === true;
}

function hpDamagePositive(ctx, pred, pctx)
{
    return pctx.event?.type === 'damageDealt' && pctx.event.amount > pctx.event.blocked;
}

// A hit broke the guard when it took the target's Block to nothing and still hurt; it met the
// guard when there was Block and the hit did not do that.
function guardOutcome(ctx, pred, pctx)
{
    const event = pctx.event;
    const rules = ctx.registries.balance.combatRules.guard;
    if (event?.type !== rules.eventType)
    {
        return false;
    }
    const blockLeft = event.blockRemaining ?? pctx.target?.block ?? NO_BLOCK;
    const healthLost = event.hpRemoved ?? event.hpLoss ?? NO_BLOCK;
    const hadBlock = event.blocked + blockLeft > NO_BLOCK;
    if (!hadBlock)
    {
        return false;
    }
    const broke = blockLeft === NO_BLOCK && healthLost > NO_BLOCK;
    return (pred.outcome === rules.brokenOutcome) === broke;
}

function healPositive(ctx, pred, pctx)
{
    return pctx.event?.type === 'healed' && pctx.event.amount > 0;
}

function manaPositive(ctx, pred, pctx)
{
    return pctx.event?.type === 'manaRestored' && pctx.event.amount > 0;
}

// A seat id on the event names the seat whenever the combat can name seats: every player entity
// is id 'player', so the bare id cannot tell an ally from the owner.
function eventSourceIsOwner(ctx, pred, pctx)
{
    if (pctx.event?.sourcePlayerId && typeof ctx.playerIdForEntity === 'function')
    {
        return pctx.event.sourcePlayerId === ctx.playerIdForEntity(pctx.owner);
    }
    return !!pctx.event && !!pctx.owner && pctx.event.sourceId === pctx.owner.id;
}

function eventTargetIsOwner(ctx, pred, pctx)
{
    if (pctx.event?.targetPlayerId && typeof ctx.playerIdForEntity === 'function')
    {
        return pctx.event.targetPlayerId === ctx.playerIdForEntity(pctx.owner);
    }
    return !!pctx.event && !!pctx.owner && pctx.event.targetId === pctx.owner.id;
}

function eventStatusIs(ctx, pred, pctx)
{
    return !!pctx.event && pctx.event.status === pred.status;
}

function everyNthCardThisCombat(ctx, pred, pctx)
{
    const record = playRecord(pctx);
    const ordinal = record
        ? record.ordinalThisCombat
        : ctx.player.counters.cardsPlayedThisCombat;
    return ordinal > 0 && ordinal % pred.n === 0;
}

function random(ctx, pred)
{
    return ctx.rng.float('misc') * PERCENT < pred.pct;
}

function levelOf(row)
{
    return row && Number.isInteger(row.level)
        ? row.level
        : 0;
}

// The skill and class ledger the combat was handed: a copy of run.skills, the owner's own in
// co-op. Without a ledger no level has been reached, so both gates answer false.
function skillLevelAtLeast(ctx, pred, pctx)
{
    const skills = ledgerFor(ctx, pctx.owner);
    return levelOf(skills && skills[pred.skill]) >= pred.level;
}

function classLevelAtLeast(ctx, pred, pctx)
{
    if ((pctx.owner || ctx.player)?.classUnequipped)
    {
        return false;
    }
    const classId = pctx.owner && pctx.owner.classId
        ? pctx.owner.classId
        : ctx.player && ctx.player.classId;
    const skills = ledgerFor(ctx, pctx.owner);
    const row = skills && classId
        ? skills[`${CLASS_LEDGER_PREFIX}${classId}`]
        : null;
    return levelOf(row) >= pred.level;
}

const CARD_SUBJECT = 'card';
const SELF_CARD = 'self';
const COMPARE_PARTS = 3;

// A number as written, or a value source read in this context; undefined when it cannot be read.
function operandValue(ctx, operand, pctx)
{
    if (typeof operand === 'number')
    {
        return operand;
    }
    return operand !== null && typeof operand === 'object'
        ? ReadValueSource(ctx, operand, pctx)
        : undefined;
}

// [value, operator, value]; a side that cannot be resolved makes the comparison false.
function compare(ctx, pred, pctx)
{
    if (!Array.isArray(pred.args) || pred.args.length !== COMPARE_PARTS)
    {
        return false;
    }
    const [left, operator, right] = pred.args;
    return CompareNumbers(operator, operandValue(ctx, left, pctx), operandValue(ctx, right, pctx));
}

function tagOn(ctx, pred, pctx)
{
    if (pred.of === CARD_SUBJECT)
    {
        return cardCarriesTag(pctx, pred.tag);
    }
    return entityTagsOf(ctx, ValueEntity(ctx, pctx, pred.of)).includes(pred.tag);
}

function inZone(ctx, pred, pctx)
{
    const instanceId = pred.card === SELF_CARD
        ? pctx.selfCard
        : pctx.event?.cardInstanceId;
    if (instanceId == null || !PILES.includes(pred.zone))
    {
        return false;
    }
    return PileHolders(ctx, pctx, pred.of).some((holder) => (holder.piles[pred.zone] || [])
        .some((card) => card.instanceId === instanceId));
}

function macro(ctx, pred, pctx, evaluate)
{
    const tree = conditionMacroTrees[pred.id];
    if (!tree)
    {
        throw new Error(`Unknown condition macro '${pred.id}'`);
    }
    return evaluate(ctx, tree, pctx);
}

function all(ctx, pred, pctx, evaluate)
{
    return pred.preds.every((part) => evaluate(ctx, part, pctx));
}

function any(ctx, pred, pctx, evaluate)
{
    return pred.preds.some((part) => evaluate(ctx, part, pctx));
}

function not(ctx, pred, pctx, evaluate)
{
    return !evaluate(ctx, pred.pred, pctx);
}

// A function, not a constant: the module cycle through the engine can reach a caller before this
// module has run, and a hoisted function declaration is already callable then.
/** Handler id to handler: the one code list of the condition vocabulary. */
export function ConditionHandlers()
{
    return Object.freeze({
        turnMetric,
        chargeAvailable,
        eventChargeConsumed,
        eventDiscardExplicit,
        enemyKilledWithStatus,
        enemyNegativeStatusNew,
        cardAbilityKindIs,
        cardTargetsAllEnemies,
        resourcePaid,
        inStance,
        atRange,
        hasStatus,
        hasBlock,
        hpBelowPct,
        firstCardThisTurn,
        firstAttackThisCombat,
        cardTypeIs,
        cardTagIs,
        chain,
        guardOutcome,
        entityTagIs,
        everyNthCardThisCombat,
        random,
        eventIsAttack,
        hpDamagePositive,
        healPositive,
        manaPositive,
        eventSourceIsOwner,
        eventTargetIsOwner,
        eventStatusIs,
        skillLevelAtLeast,
        classLevelAtLeast,
        all,
        any,
        not,
        compare,
        tagOn,
        inZone,
        macro,
    });
}
