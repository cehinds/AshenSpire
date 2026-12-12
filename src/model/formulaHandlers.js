// src/model/formulaHandlers.js — the table of value handlers behind the formula ops (SPEC §3.5).
// The values vocabulary (the game package's rules/vocab/values.json) names each handler by id;
// formulas.js checks every entry against this table at load. A handler returns the node's
// unclamped number; `min` / `max` and the final floor stay with the evaluator.
//
// handler(node, ctx, evaluator) where evaluator = { evalNode(node, ctx), evaluate(node, ctx) }.
//
// Headless: no document/window/localStorage/timers.

import { CounterstrikeAmount } from './counterstrike.js';
import { StatOfAmount } from './formulaStatOf.js';

const PERCENT = 100;
const DEFAULT_PER = 1;
const SELF_REF = 'self';
const OWNER_REF = 'owner';

function argsOf(node)
{
    if (!Array.isArray(node.args))
    {
        throw new Error(`Formula '${node.f}' requires an args array`);
    }
    return node.args;
}

function numField(node, field)
{
    const value = node[field];
    if (typeof value !== 'number')
    {
        throw new Error(`Formula '${node.f}' requires numeric field '${field}'`);
    }
    return value;
}

function resolveRef(ctx, of, op)
{
    if (of == null)
    {
        throw new Error(`Formula '${op}' requires an 'of' entity ref`);
    }
    const entity = (ctx.entities || {})[of];
    if (entity == null)
    {
        throw new Error(`Formula '${op}': entity ref '${of}' did not resolve in this context`);
    }
    return entity;
}

function resolveOne(ctx, of, op)
{
    const entity = resolveRef(ctx, of, op);
    if (Array.isArray(entity))
    {
        throw new Error(`Formula '${op}' cannot target '${of}' (a group); use a single entity ref`);
    }
    return entity;
}

function resolveMany(ctx, of, op)
{
    const entity = resolveRef(ctx, of, op);
    return Array.isArray(entity)
        ? entity
        : [entity];
}

// Status stacks of an entity; meter statuses report their meter value (their build-up points)
// as their "stacks" (SPEC §3.5, §3.7).
function stacksOf(entity, statusId)
{
    if (typeof statusId !== 'string')
    {
        throw new Error("Formula 'stacks' requires a 'status' id");
    }
    const instance = entity && entity.statuses
        ? entity.statuses[statusId]
        : null;
    if (!instance)
    {
        return 0;
    }
    return instance.meter
        ? instance.meter.value
        : instance.stacks || 0;
}

function perOf(node)
{
    return node.per != null
        ? node.per
        : DEFAULT_PER;
}

function add(node, ctx, evaluator)
{
    return argsOf(node).reduce((total, part) => total + evaluator.evalNode(part, ctx), 0);
}

function mul(node, ctx, evaluator)
{
    return argsOf(node).reduce((total, part) => total * evaluator.evalNode(part, ctx), 1);
}

function percentMaxHp(node, ctx)
{
    const entity = resolveOne(ctx, node.of, node.f);
    return (entity.maxHp * numField(node, 'pct')) / PERCENT;
}

function missingHp(node, ctx)
{
    const entity = resolveOne(ctx, node.of, node.f);
    return Math.max(0, entity.maxHp - entity.hp);
}

// The pool's headroom, for a rule that restores it to full without stating a number the entity
// already knows.
function missingMana(node, ctx)
{
    const entity = resolveOne(ctx, node.of, node.f);
    return Math.max(0, (entity.maxMana || 0) - (entity.mana || 0));
}

function stacks(node, ctx)
{
    const entities = resolveMany(ctx, node.of, node.f);
    let total = 0;
    for (const entity of entities)
    {
        total += stacksOf(entity, node.status);
    }
    if (node.per != null && !(Number.isFinite(node.per) && node.per > 0))
    {
        throw new Error(`stacks per must be a positive number, got ${node.per}`);
    }
    return node.per != null
        ? Math.floor(total / node.per)
        : total;
}

function stackCountOf(row)
{
    return row.stacks || row.meter?.value || 0;
}

// The numbers a `metric` node can read, from the entity's ability ledger and the evaluation context.
function metricValues(node, ctx, entity)
{
    const readsOwnLedger = node.of === undefined || node.of === SELF_REF || node.of === OWNER_REF;
    const state = readsOwnLedger && ctx.metricsBefore
        ? ctx.metricsBefore
        : entity.abilityRiders || {};
    const wanted = node.statuses || [];
    const active = Object.entries(entity.statuses || {})
        .filter(([id, row]) => stackCountOf(row) > 0 && wanted.includes(id))
        .map(([, row]) => row);
    return {
        weaponDamage: ctx.weaponDamage || 0,
        negativeStatusTypes: active.length,
        negativeStatusStacks: active.reduce((total, row) => total + stackCountOf(row), 0),
        damageTakenThisTurn: state.hpLostSinceTurnStart || 0,
        sameCardPlays: state.cardUsesCombat?.[ctx.cardId] || 0,
        cardsPlayed: state.cardsPlayed || 0,
        distinctTypes: Object.keys(state.typePlays || {}).length,
        manaSpent: ctx.manaSpent || 0,
        staminaSpent: ctx.staminaSpent || 0,
        evadeStackGain: Number(ctx.evadeStackGain) || 0,
    };
}

function metric(node, ctx)
{
    const entity = resolveOne(ctx, node.of || SELF_REF, node.f);
    const values = metricValues(node, ctx, entity);
    if (!(node.metric in values))
    {
        throw new Error('Unknown combat metric');
    }
    return values[node.metric] * perOf(node);
}

function energySpent(node, ctx)
{
    const spent = ctx.energySpent != null
        ? ctx.energySpent
        : 0;
    return spent * perOf(node);
}

function blockOf(node, ctx)
{
    return resolveOne(ctx, node.of, node.f).block;
}

function hpOf(node, ctx)
{
    return resolveOne(ctx, node.of, node.f).hp;
}

function cardsPlayedThisTurn(node, ctx)
{
    const played = ctx.cardsPlayedThisTurn != null
        ? ctx.cardsPlayedThisTurn
        : 0;
    return played * perOf(node);
}

// How many plays just before this one this turn share its group (the run a chain has built).
function chainLength(node, ctx)
{
    return ctx.chainRun
        ? ctx.chainRun(node.family, node.value) * perOf(node)
        : 0;
}

function cardsInHand(node, ctx)
{
    return (ctx.cardsInHand ?? 0) * perOf(node);
}

// Counterstrike on a formula amount (docs/combat-card-traits-contract.md): the base is floored,
// then a + max(floor(a x pct), 1) for a > 0.
function traitBonus(node, ctx, evaluator)
{
    return CounterstrikeAmount(evaluator.evaluate(node.base, ctx), numField(node, 'pct'));
}

// A stat the entity does not carry reads 0 (an old run, an enemy, a stat since removed).
function statOf(node, ctx)
{
    return StatOfAmount(node, resolveOne(ctx, node.of, node.f));
}

// A function, not a constant: the module cycle through the engine can reach a caller before this
// module has run, and a hoisted function declaration is already callable then.
/** Handler id to handler: the one code list of the value vocabulary. */
export function ValueHandlers()
{
    return Object.freeze({
        add,
        mul,
        percentMaxHp,
        missingHp,
        missingMana,
        stacks,
        metric,
        energySpent,
        blockOf,
        hpOf,
        cardsPlayedThisTurn,
        chainLength,
        cardsInHand,
        traitBonus,
        statOf,
    });
}
