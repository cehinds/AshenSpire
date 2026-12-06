// src/engine/valueSources.js — the engine's table of condition value sources (SPEC §3.6).
// The values vocabulary (the game package's rules/vocab/values.json, scope condition) names each
// handler by id; conditionHandlers.js reads a number through ReadValueSource and checks the table
// against the vocabulary at load. A source that cannot be resolved (no such entity, zone or
// field) answers undefined and never throws, so a compare over it is simply false.
//
// handler(ctx, node, pctx, entry) where pctx is the evaluation context of the gated trigger.
//
// Headless: no document/window/localStorage/timers.

import { statusStacksWithStance } from './concurrentStances.js';
import { resolveCard as ResolveCard } from '../model/registries.js';
import { cardKind } from '../model/tree.js';
import { NumericStaminaCost } from '../model/chargedCost.js';
import { CompareNumbers } from '../model/compareOperators.js';
import { PILES } from '../model/schemas.js';
import {
    VALUE_SCOPES,
    VOCAB_KINDS,
    VocabEntries,
    VocabScoped,
} from '../model/ruleVocab.js';

const SELF = 'self';
const TARGET = 'target';
const SOURCE_REF = 'source';
const OWNER = 'owner';
const OPPONENT = 'opponent';
const ANY = 'any';
const PERCENT = 100;

function isNumber(value)
{
    return typeof value === 'number' && Number.isFinite(value);
}

function entityById(ctx, id)
{
    if (id == null)
    {
        return null;
    }
    if (ctx.player && ctx.player.id === id)
    {
        return ctx.player;
    }
    return (ctx.enemies || []).find((enemy) => enemy.id === id) ?? null;
}

/**
 * The event that fired the trigger: the condition context's own at trigger level, the queued
 * action's meta at effect level, so a value source reads it the same way at both.
 */
export function TriggeringEvent(pctx)
{
    return pctx.event ?? pctx.meta?.event;
}

/** The instance id of the card whose trigger this is, at trigger level or effect level. */
export function TriggerCardId(pctx)
{
    return pctx.selfCard ?? pctx.meta?.selfCard;
}

function sourceEntity(ctx, pctx)
{
    const event = TriggeringEvent(pctx);
    const seatId = event?.sourcePlayerId;
    if (seatId && ctx.players instanceof Map)
    {
        return ctx.players.get(seatId)?.entity ?? null;
    }
    return entityById(ctx, event?.sourceId) ?? pctx.source ?? null;
}

/** The entity a value source's `of` names, or null. */
export function ValueEntity(ctx, pctx, of)
{
    switch (of)
    {
        case SELF:
            return pctx.owner || pctx.source || ctx.player || null;
        case TARGET:
            return pctx.target || null;
        case SOURCE_REF:
            return sourceEntity(ctx, pctx);
        default:
            return null;
    }
}

// The card piles and registries a seat holds: its own in co-op, the one player's otherwise.
function seatHolding(ctx, entity)
{
    if (ctx.players instanceof Map && typeof ctx.playerIdForEntity === 'function')
    {
        const seatId = ctx.playerIdForEntity(entity);
        const seat = seatId
            ? ctx.players.get(seatId)
            : null;
        if (seat)
        {
            return {
                piles: seat.piles,
                registries: ctx.registriesForPlayer?.(seatId) || ctx.registries,
            };
        }
    }
    if (entity === ctx.player)
    {
        return {
            piles: ctx.piles,
            registries: ctx.registries,
        };
    }
    return {
        piles: entity?.piles,
        registries: ctx.registries,
    };
}

function opponentsOf(ctx, owner)
{
    return owner?.kind === 'player' || owner === ctx.player
        ? ctx.enemies || []
        : [ctx.player];
}

/** Every pile holder `of` names, relative to the trigger's owner: { piles, registries }[]. */
export function PileHolders(ctx, pctx, of)
{
    const owner = ValueEntity(ctx, pctx, SELF);
    const own = of === OWNER || of === ANY
        ? [seatHolding(ctx, owner)]
        : [];
    const others = of === OPPONENT || of === ANY
        ? opponentsOf(ctx, owner).map((entity) => seatHolding(ctx, entity))
        : [];
    return [...own, ...others].filter((holder) => holder.piles && typeof holder.piles === 'object');
}

function cardMatches(holder, card, node)
{
    if (!holder.registries.cards.has(card.cardId))
    {
        return false;
    }
    const resolved = ResolveCard(holder.registries, card);
    if (node.tag !== undefined && !(resolved.tags || []).includes(node.tag))
    {
        return false;
    }
    if (node.type !== undefined && cardKind(resolved) !== node.type)
    {
        return false;
    }
    if (node.cost !== undefined)
    {
        const price = NumericStaminaCost(resolved, undefined);
        return CompareNumbers(node.cost.op, price, node.cost.value);
    }
    return true;
}

// A cost filter that is present must be { op, value }; anything else cannot be read.
function costFilterReadable(node)
{
    const cost = node.cost;
    return cost === undefined
        || (cost !== null && typeof cost === 'object' && isNumber(cost.value));
}

function count(ctx, node, pctx)
{
    if (!PILES.includes(node.zone) || !costFilterReadable(node))
    {
        return undefined;
    }
    const holders = PileHolders(ctx, pctx, node.of)
        .filter((holder) => Array.isArray(holder.piles[node.zone]));
    if (holders.length === 0)
    {
        return undefined;
    }
    return holders.reduce((total, holder) => total + holder.piles[node.zone]
        .filter((card) => cardMatches(holder, card, node)).length, 0);
}

// The first table of the entry's `tables` (attributes, then derived ratings) that holds the key.
function stat(ctx, node, pctx, entry)
{
    const entity = ValueEntity(ctx, pctx, node.of);
    const tables = (entry.tables ?? []).map((name) => entity?.[name]);
    const found = tables.map((table) => table?.[node.key]).find(isNumber);
    return found;
}

function resource(ctx, node, pctx, entry)
{
    const field = entry.entityFields?.[node.key];
    const value = field
        ? ValueEntity(ctx, pctx, node.of)?.[field]
        : undefined;
    return isNumber(value)
        ? value
        : undefined;
}

function hpPct(ctx, node, pctx)
{
    const entity = ValueEntity(ctx, pctx, node.of);
    if (!entity || !isNumber(entity.hp) || !isNumber(entity.maxHp) || entity.maxHp <= 0)
    {
        return undefined;
    }
    return Math.floor((entity.hp * PERCENT) / entity.maxHp);
}

function statusStacks(ctx, node, pctx)
{
    const entity = ValueEntity(ctx, pctx, node.of);
    if (!entity || typeof node.status !== 'string')
    {
        return undefined;
    }
    return statusStacksWithStance(ctx, entity, node.status);
}

function turn(ctx)
{
    return isNumber(ctx.turn)
        ? ctx.turn
        : undefined;
}

function eventValue(ctx, node, pctx)
{
    const value = TriggeringEvent(pctx)?.[node.field];
    return isNumber(value)
        ? value
        : undefined;
}

// A function, not a constant: the module cycle through the engine can reach a caller before this
// module has run, and a hoisted function declaration is already callable then.
/** Handler id to handler: the one code list of the condition value sources. */
export function ValueSourceHandlers()
{
    return Object.freeze({
        count,
        stat,
        resource,
        hpPct,
        statusStacks,
        turn,
        eventValue,
    });
}

const CONDITION_VALUES = VocabScoped(VOCAB_KINDS.values, VALUE_SCOPES.condition);

/** The condition value source entries (vocabulary), for the load checks. */
export function ConditionValueVocab()
{
    return CONDITION_VALUES;
}

/** The number a value source reads in this context, or undefined when it cannot be resolved. */
export function ReadValueSource(ctx, node, pctx, handlers = ValueSourceHandlers())
{
    const entries = VocabEntries(VOCAB_KINDS.values, CONDITION_VALUES);
    const entry = entries.find((row) => row.id === node?.f);
    if (!entry)
    {
        return undefined;
    }
    return handlers[entry.handler](ctx, node, pctx, entry);
}
