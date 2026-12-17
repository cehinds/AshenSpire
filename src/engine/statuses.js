import { fixCoreEnabled, fixCoreStatusDefinition } from '../model/fixCoreMechanics.js';
import { GainStackPool, LoseStackPool, StackPoolActive, StackPoolPointsOf } from './stackPool.js';
import { StackPoolPart } from '../model/features/stackPool.js';
import { ItemStatusStacks } from './itemPropertyHooks.js';
import { SwitchedOffStatusIds, TurnStartStackLosses } from '../model/features/featureValues.js';
import { fixCoreRules } from '../model/fixCoreRulesCache.js';
import { GearTypeEffectsEnabled } from '../model/gearEffects.js';
// src/engine/statuses.js — generic status-model interpreter (SPEC §3.7)
//
// Statuses are CONTENT, not code: this module interprets stackMode, decay
// (none / perTurnEnd / {duration} / onConsume), build-up meters (growthMult +
// onFill), and modifiers consulted by the damage/block math (SPEC §4.2).
// It contains no entity-specific code and never names a status id
// (design law §3.1(2)).
//
// Status instance shape on an entity:
//   entity.statuses[statusId] = { stacks, duration?, meter?: { value, max } }
// Meter statuses keep their build-up points in meter.value; their "stacks"
// (for formulas, predicates, tooltips) IS the meter value.
//
// ctx is the combat context (see engine/combat.js): must provide
// ctx.registries, ctx.emit(type, payload), ctx.enqueue(action),
// ctx.player, ctx.enemies.
//
// Headless: no document/window/localStorage/timers.

import { MODIFIER_KEYS } from '../model/schemas.js';
import * as Control from './combatStatusControl.js';
import { syncWardMaximum, syncPoiseMaximum } from './combatPools.js';
import { weaknessStackBonus } from './weaknesses.js';
import { dampBurnStacks } from './elementRules.js';

export function getStatusInstance(entity, statusId) {
  return (entity && entity.statuses && entity.statuses[statusId]) || null;
}

export function getStacks(entity, statusId) {
  const inst = getStatusInstance(entity, statusId);
  if (!inst) return 0;
  return inst.meter ? inst.meter.value : inst.stacks || 0;
}

export function hasStatus(entity, statusId) {
  return getStacks(entity, statusId) > 0;
}

// A status can carry a Ward or Poise bonus (bonuses['status:<id>']): the pools follow it at once.
function syncPoolsAfterStatus(ctx, target) {
  if (ctx?.combatExpansionVersion !== 2 || !target) return;
  syncWardMaximum(ctx, target);
  syncPoiseMaximum(ctx, target);
}

const SWITCHED_OFF_STATUSES = SwitchedOffStatusIds();
const TURN_START_LOSSES = TurnStartStackLosses();
const TURN_START_REASON = 'ownerTurnStart';
const PER_TURN_END_DECAY = 'perTurnEnd';
const EVADE_STATUS_ID = 'evade';
const STACK_POOL_ACCESS = Object.freeze({
  stacksOf: getStacks,
  removeRaw: removeStatusRaw,
});

/**
 * applyStatus(ctx, target, statusId, stacks, source?) — the applyStatus opcode
 * body. Interprets stackMode; feeds meters; refreshes durations; fires
 * meter onFill (SPEC §3.7). Emits statusApplied (and meterFilled on fill).
 */
export function applyStatus(ctx, target, statusId, stacks = 1, source = null, options = {}) {
  // A status whose feature file is switched off (games/ashenspire/content/features/) is never applied.
  if (SWITCHED_OFF_STATUSES.has(statusId))
  {
    return;
  }
  // An item property can make a status smaller on the player (W25 step 6); one shortened to nothing is not applied.
  const shortened = ItemStatusStacks(target, statusId, stacks);
  if (shortened !== stacks) { if (shortened <= 0) return; stacks = shortened; }
  // Damp (SPEC 4.7): Burn applied to a Damp holder is halved.
  if (statusId === 'burn' && fixCoreEnabled(ctx)) stacks = dampBurnStacks(target, stacks);
  const before = getStacks(target, statusId);
  const poolPointsBefore = StackPoolPointsOf(ctx, target, statusId);
  // Enemy weaknesses (SPEC 5.3): a status an opponent applies to an enemy weak to it lands with extra stacks.
  const weakBonus = stacks > 0 ? weaknessStackBonus(ctx, target, statusId, source) : 0;
  if (weakBonus > 0) ctx.emit?.('weaknessTriggered', { sourceId: source?.id || null, targetId: target.id, to: statusId, effect: 'stacks', amount: weakBonus });
  const result = applyStatusRaw(ctx, target, statusId, stacks + weakBonus, source);
  // Persistence belongs to the granting effect, not every later application.
  if (fixCoreEnabled(ctx) && statusId === 'precision') {
    const inst = target?.statuses?.[statusId];
    const tags = options.tags || [];
    if (inst && tags.some(tag => (typeof tag === 'string' ? tag : tag?.id) === 'trait:persistent')) {
      inst.persistentStacks = Math.min(inst.stacks, (inst.persistentStacks || 0) + Math.max(0, inst.stacks - before));
    }
  }
  GainStackPool(ctx, target, statusId, {
    stacksBefore: before,
    stacksAfter: getStacks(target, statusId),
    pointsBefore: poolPointsBefore,
  });
  syncPoolsAfterStatus(ctx, target);
  return result;
}

// The one place a status instance is built, for a gain and for a restore alike: meter and proc
// statuses count in their meter, the rest in stacks, and a duration status starts its clock.
function newStatusInstance(def)
{
  const inst = { stacks: 0 };
  if (def.meter)
  {
    inst.meter = {
      value: 0,
      max: def.meter.max,
    };
  }
  else if (def.proc)
  {
    inst.meter = {
      value: 0,
      max: def.proc.threshold,
    };
  }
  if (isDurationDecay(def.decay))
  {
    inst.duration = def.decay.duration;
  }
  return inst;
}

/**
 * StatusState(entity, statusId) — everything a status holds that a restore must bring back:
 * { stacks: the effective total (the meter's value for a meter status), meter: the whole meter,
 * ...every other field of the instance, such as a remaining duration, and linked: the fighter
 * fields the status's pool keeps outside the instance, such as Ward's points }, or null when the
 * status is not held.
 * Plain data; the pool's field name comes from the feature catalog, not from code.
 */
export function StatusState(entity, statusId)
{
  const inst = getStatusInstance(entity, statusId);
  if (!inst)
  {
    return null;
  }
  const { stacks, meter, ...others } = structuredClone(inst);
  return {
    stacks: meter
      ? meter.value
      : stacks,
    ...(meter ? { meter } : {}),
    ...others,
    ...linkedFieldsOf(entity, statusId),
  };
}

// The fighter fields a status's pool keeps outside its instance, as { linked: { field: value } }.
function linkedFieldsOf(entity, statusId)
{
  const pool = StackPoolPart(statusId);
  const held = pool && entity[pool.field];
  return Number.isFinite(held)
    ? { linked: { [pool.field]: held } }
    : {};
}

// Puts the linked fields back as captured; a field the state lacks is cleared.
function restoreLinkedFields(target, statusId, linked)
{
  const pool = StackPoolPart(statusId);
  if (!pool)
  {
    return;
  }
  if (linked?.[pool.field] === undefined)
  {
    delete target[pool.field];
    return;
  }
  target[pool.field] = linked[pool.field];
}

/**
 * RestoreStatusState(ctx, target, statusId, state) — puts a status back as StatusState captured
 * it: the instance is built the way a gain builds it, then its total and every other captured
 * field are set exactly. Nothing fires (no applied event, no gain hooks, no meter fill), but the
 * derived Ward and Poise pools follow. A null state, or a total of 0 or less, clears the status.
 */
export function RestoreStatusState(ctx, target, statusId, state)
{
  if (!target)
  {
    return;
  }
  const total = state?.stacks ?? 0;
  if (total <= 0)
  {
    delete target.statuses[statusId];
    restoreLinkedFields(target, statusId, null);
  }
  else
  {
    const { stacks, linked, meter, ...others } = structuredClone(state);
    const inst = newStatusInstance(statusDefinition(ctx, statusId));
    if (inst.meter)
    {
      // The captured meter keeps a maximum the status grew; the total is always the state's own.
      inst.meter = {
        ...inst.meter,
        ...meter,
        value: stacks,
      };
    }
    else
    {
      inst.stacks = stacks;
    }
    target.statuses[statusId] = Object.assign(inst, others);
    restoreLinkedFields(target, statusId, linked);
  }
  // A status can carry a Ward or Poise bonus, so the derived pools follow the new total.
  syncPoolsAfterStatus(ctx, target);
}

/** Sets a status's total and keeps whatever else it already held (a duration, say). */
export function SetStatusTotal(ctx, target, statusId, total)
{
  const held = StatusState(target, statusId);
  RestoreStatusState(ctx, target, statusId, total > 0
    ? {
      ...held,
      stacks: total,
    }
    : null);
}

function applyStatusRaw(ctx, target, statusId, stacks = 1, source = null) {
  if (!(fixCoreEnabled(ctx) && fixCoreRules(ctx, target).statuses.overrides?.[statusId]) && Control.applyExpansionActiveStatus(ctx, target, statusId, stacks, source)) return;
  const def = statusDefinition(ctx, statusId);
  if (!target || !target.alive) return;
  const previousTotal = getStacks(target, statusId);
  const wasAbsent = previousTotal <= 0;
  let amount = Math.floor(stacks);
  if (amount <= 0 && def.stackMode !== 'unique') return;

  // Threshold-proc resistance (#61): a carried resist status blocks part of
  // every incoming application of the status it names. The blocked portion is
  // ceil(amount × percent / 100) — resistance rounds in the defender's favor.
  // Refusal has a receipt: procResisted fires whenever anything was blocked,
  // so applying into resistance answers visibly, never silently.
  if (def.proc) {
    let blocked = 0;
    for (const [otherId, otherInst] of Object.entries(target.statuses)) {
      if (!otherInst || (otherInst.meter ? otherInst.meter.value : otherInst.stacks) <= 0) continue;
      const otherDef = ctx.registries.statuses.get(otherId);
      if (otherDef && otherDef.resists && otherDef.resists.status === statusId) {
        blocked += Math.ceil(amount * otherDef.resists.percent / 100);
      }
    }
    if (blocked > 0) {
      blocked = Math.min(blocked, amount);
      amount -= blocked;
      ctx.emit('procResisted', { targetId: target.id, status: statusId, blocked, applied: amount, ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(target) } : {}) });
      if (amount <= 0) return;
    }
  }

  const inst = target.statuses[statusId] ?? (target.statuses[statusId] = newStatusInstance(def));

  switch (def.stackMode) {
    case 'add':
      if (inst.meter) inst.meter.value += amount;
      else inst.stacks += amount;
      break;
    case 'refresh':
      if (inst.meter) inst.meter.value = Math.max(inst.meter.value, amount);
      else inst.stacks = Math.max(inst.stacks, amount);
      break;
    case 'unique':
      if (inst.meter) inst.meter.value = Math.max(inst.meter.value, 1);
      else inst.stacks = 1;
      break;
    default:
      throw new Error(`Unknown stackMode '${def.stackMode}' on status '${statusId}'`);
  }

  // Re-applying a duration status adds stacks (above) AND refreshes duration.
  if (isDurationDecay(def.decay)) {
    inst.duration = def.decay.duration;
  }

  ctx.emit('statusApplied', {
    sourceKind: source?.kind,
    targetKind: target.kind, wasAbsent,
    ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source), targetPlayerId: ctx.playerIdForEntity(target) } : {}),
    targetId: target.id,
    sourceId: source ? source.id : null,
    status: statusId,
    stacks: amount,
    previousTotal,
    total: getStacks(target, statusId),
  });

  if (def.proc) checkProcFill(ctx, target, statusId, def, inst, source);
  else if (inst.meter) checkMeterFill(ctx, target, statusId, def, inst);
  Control.afterStatusGrant(ctx, target, statusId);
}

// Threshold-proc fill (#61, Constantine's direction 2026-08-06). Deliberate
// deltas vs checkMeterFill below: the build-up RESETS TO ZERO after the proc
// (overflow dropped — "then the threshold resets to zero") and the threshold
// is CONSTANT (no ×1.5 escalation). A single application larger than the
// threshold procs exactly once and drops the rest, so no fill loop exists.
//
// THE OWN-PROC INVARIANT (checkable): the burst is its own damage-record
// entry — procBurst + its own hpLost — never folded into the triggering
// hit's damageDealt. Payload order downstream is the fixed causal sentence:
// burst → poise chunk → stagger → extra effects → resistance.
function checkProcFill(ctx, entity, statusId, def, inst, source) {
  if (inst.meter.value < inst.meter.max) return;
  const killReceipt = { targetStatusesBefore: structuredClone(entity.statuses), sourceId: source?.id, ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source) } : {}) };
  const p = def.proc;
  inst.meter.value = 0; // reset to zero — overflow dropped, threshold constant
  const pct = Math.floor((entity.maxHp * p.burstPercent) / 100);
  const burst = Math.max(p.burstMin, Math.min(p.burstMax, pct));
  ctx.emit('procBurst', {
    ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(entity) } : {}),
    targetId: entity.id,
    status: statusId,
    amount: burst,
    threshold: inst.meter.max,
    poiseDamage: p.poiseDamage || 0,
    stagger: !!p.stagger,
  });
  const enq = (effect) => ctx.enqueue({ effect, source: entity, owner: entity, target: entity, meta: { killReceipt } });
  enq({ op: 'loseHp', target: 'self', amount: burst, cause: `proc:${statusId}` });
  if (p.poiseDamage > 0 && entity.kind === 'enemy') enq({ op: 'poiseDamage', amount: p.poiseDamage });
  if (p.stagger && entity.kind === 'enemy') enq({ op: 'stagger' });
  for (const eff of p.effects || []) enq(eff);
  if (p.resistance) {
    // Tag-gated post-proc resistance: creature tags live on the enemy def.
    const enemyDef = entity.kind === 'enemy' && ctx.registries.enemies.get(entity.enemyId);
    const tags = (enemyDef && enemyDef.tags) || [];
    if (tags.some((t) => p.resistance.tags.includes(t))) {
      enq({ op: 'applyStatus', target: 'self', status: p.resistance.status, stacks: 1 });
    }
  }
}

// Build-up meter fill loop: emit meterFilled, enqueue onFill effects (owner =
// the entity carrying the meter), reset value (overflow carries), grow the
// threshold by growthMult (rounded up) unless growth is disabled by any
// combatant's meterMaxGrowthDisabled modifier (SPEC §3.7, §4.4).
function checkMeterFill(ctx, entity, statusId, def, inst) {
  let guard = 0;
  while (inst.meter.value >= inst.meter.max) {
    if (++guard > 100) throw new Error(`Meter '${statusId}' fill loop did not terminate`);
    inst.meter.value -= inst.meter.max;
    ctx.emit('meterFilled', {
      targetId: entity.id,
      status: statusId,
      threshold: inst.meter.max,
    });
    const growth = def.meter.growthMult != null ? def.meter.growthMult : 1;
    if (growth !== 1 && !anyCombatantFlag(ctx, 'meterMaxGrowthDisabled')) {
      inst.meter.max = Math.ceil(inst.meter.max * growth);
    }
    for (const eff of def.meter.onFill || []) {
      ctx.enqueue({ effect: eff, source: entity, owner: entity, target: entity, meta: {} });
    }
  }
}

export function removeStatus(ctx, target, statusId, opts = {}) {
  const before = getStacks(target, statusId);
  if (StackPoolActive(ctx, statusId))
  {
    const result = LoseStackPool(ctx, target, statusId, opts, STACK_POOL_ACCESS);
    syncPoolsAfterStatus(ctx, target);
    return result;
  }
  const result = removeStatusRaw(ctx, target, statusId, opts);
  TakeFromBreakGrant(target, statusId, before - getStacks(target, statusId));
  syncPoolsAfterStatus(ctx, target);
  return result;
}

function removeStatusRaw(ctx, target, statusId, opts = {}) {
  if (!target.statuses[statusId]) return;
  const before = getStacks(target, statusId);
  if (opts.amount !== undefined) {
    const instance = target.statuses[statusId];
    const field = instance.meter ? 'value' : 'stacks';
    const holder = instance.meter || instance;
    holder[field] = Math.max(0, holder[field] - opts.amount);
    if (instance.persistentStacks !== undefined) instance.persistentStacks = Math.min(instance.persistentStacks, holder[field]);
    if (holder[field] > 0) {
      if (['consumed', 'ownerTurnStart', 'ownerTurnEnd'].includes(opts.reason)) ctx.emit('statusRemoved', { targetId: target.id, status: statusId, amount: before - getStacks(target, statusId), reason: opts.reason });
      return;
    }
  }
  delete target.statuses[statusId];
  if (opts.reason === 'consumed' || opts.reason === 'ownerTurnStart') ctx.emit('statusRemoved', { targetId: target.id, status: statusId, amount: before, reason: 'consumed' });
  if (!opts.silent) {
    ctx.emit('statusExpired', { targetId: target.id, status: statusId, reason: opts.reason || 'removed' });
  }
}

/** ClearTurnBoosts(ctx, entity) — remove the stacks a `thisTurn` applyStatus granted, at the end of the owner's turn. */
export function ClearTurnBoosts(ctx, entity) {
  const boosts = entity.turnBoosts;
  if (!boosts) return;
  const bases = entity.turnBoostBases || {};
  for (const [statusId, stacks] of Object.entries(boosts)) {
    const inst = entity.statuses?.[statusId];
    if (!inst) continue;
    // Remove at most the boost still present: a loss since the grant takes the boost first, so stacks the owner held
    // before it (or gained since, without `thisTurn`) are never eaten. A boost saved without a base keeps the old subtraction.
    const present = Number.isFinite(bases[statusId]) ? Math.max(0, Math.min(stacks, inst.stacks - bases[statusId])) : stacks;
    inst.stacks -= present;
    TakeFromBreakGrant(entity, statusId, present);
    if (getStacks(entity, statusId) <= 0) removeStatus(ctx, entity, statusId, { reason: 'expired' });
  }
  delete entity.turnBoosts;
  delete entity.turnBoostBases;
}

/**
 * TakeFromBreakGrant(target, statusId, loss) — the one helper every stack-loss path calls (removeStatus: a cleanse, a consume, turn-start decay;
 * turn-end decay; ClearTurnBoosts). A loss takes the stacks a Poise break added FIRST, then the rest, so a gain from another source made after the
 * break (or before it) is never mistaken for the grant: base 1, break +2, Bash +2, lose 1 leaves a grant of 1 and expiry takes it, leaving 3.
 */
export function TakeFromBreakGrant(target, statusId, loss) {
  const grant = target?.broken?.statusGrants?.[statusId];
  if (!grant || !(loss > 0)) return;
  grant.granted = Math.max(0, grant.granted - loss);
}

/**
 * RemoveBreakGrants(ctx, entity, grants) — remove what a Poise break added ({ id: { granted } }), never more than the grant that is left: every loss since
 * the break took the grant first (TakeFromBreakGrant), so stacks from another source (Bash, a later card) are never eaten.
 */
export function RemoveBreakGrants(ctx, entity, grants) {
  for (const [id, { granted }] of Object.entries(grants || {})) {
    const inst = entity.statuses?.[id];
    if (!inst) continue;
    const present = Math.max(0, Math.min(granted, inst.stacks));
    if (present > 0) removeStatus(ctx, entity, id, { amount: present, reason: 'brokenEnd' });
  }
}

/**
 * decayAtTurnEnd(ctx, entity) — apply per-owner-turn-end decay:
 *   'perTurnEnd'   → −1 stack (expire at 0)
 *   { duration }   → −1 turn (expire at 0; stacks untouched until then)
 *   'none' / 'onConsume' → untouched
 */
const reachDecaysAtOwnerEnd = (ctx, id, def) => id === 'reach' && GearTypeEffectsEnabled(ctx) && def.decay === 'perTurnEnd';

export function decayAtTurnEnd(ctx, entity) {
  // Core 2 (owner, 2026-10-31): Precision no longer clears wholesale at owner turn end; it loses a stack at turn start like Evade.
  if (fixCoreEnabled(ctx)) {
    // Current gear's Reach lasts through its owner's turn; older snapshots keep the Core start clock.
    if (entity.statuses?.reach && reachDecaysAtOwnerEnd(ctx, 'reach', statusDefinition(ctx, 'reach'))) removeStatus(ctx, entity, 'reach', { amount: 1, reason: 'ownerTurnEnd' });
    return;
  }
  for (const statusId of Object.keys(entity.statuses)) {
    const inst = entity.statuses[statusId];
    const def = statusDefinition(ctx, statusId);
    // Precision decays only under Core 2, at turn start (decayAtTurnStart); legacy Precision never decays.
    if (statusId === 'precision') continue;
    if (def.decay === 'perTurnEnd') {
      if (inst.meter) inst.meter.value -= 1;
      else { inst.stacks -= 1; TakeFromBreakGrant(entity, statusId, 1); }
      // A stack that carries a Ward or Poise bonus moves the pool at once, not at the next status change.
      syncPoolsAfterStatus(ctx, entity);
      if (getStacks(entity, statusId) <= 0) {
        removeStatus(ctx, entity, statusId, { reason: 'decayed' });
      }
    } else if (isDurationDecay(def.decay)) {
      inst.duration -= 1;
      if (inst.duration <= 0) {
        removeStatus(ctx, entity, statusId, { reason: 'expired' });
      }
    }
  }
}

function isDurationDecay(decay) {
  return decay !== null && typeof decay === 'object' && typeof decay.duration === 'number';
}

// ---------------------------------------------------------------------------
// Modifier aggregation (SPEC §3.7 → consulted by §4.2 math)
//
// Sources: every status on the entity, plus (for the player) the active
// stance's modifiers. Semantics:
//   *Mult   — flat per status (NOT scaled by stacks); values multiply.
//   *Add    — value × stacks; values sum.
//   flags   — true if any source has them.
//   blockCap— max of declared caps (the most generous wins).
// ---------------------------------------------------------------------------

// EVERY ONE OF THESE READS IS A STRING TYPED AT A CALL SITE, and a mis-typed
// one used to return 1 / 0 / false — the graceful default that makes a defect
// quiet. `MODIFIER_KEYS` is the closed set that says which strings are real, so
// it does the saying: an unknown key is named once, with the legal set beside
// it, and the caller still gets its default so a typo cannot black out a fight.
// This is also what gives that vocabulary a reader — it had none, and a closed
// set nothing reads is decoration a future author edits INSTEAD of the schema.
const MODIFIER_SET = new Set(MODIFIER_KEYS);
const unknownModifiers = new Set();
function knownModifier(key) {
  if (MODIFIER_SET.has(key) || unknownModifiers.has(key)) return;
  unknownModifiers.add(key);
  console.error(`[modifiers] '${key}' is not a modifier key — it will always read as the default. Legal: ${MODIFIER_KEYS.join(', ')}`);
}

function* modifierSources(ctx, entity) {
  for (const statusId of Object.keys(entity.statuses)) {
    const def = statusDefinition(ctx, statusId);
    if (def.modifiers) yield { modifiers: def.modifiers, stacks: getStacks(entity, statusId) };
  }
  if (entity.kind === 'player' && entity.stanceId) {
    const stance = ctx.registries.stances.get(entity.stanceId);
    if (stance.modifiers) yield { modifiers: stance.modifiers, stacks: 1 };
  }
}

/** Product of flat multipliers for `key` ('damageDealtMult', ...). */
export function getMult(ctx, entity, key) {
  knownModifier(key);
  let m = 1;
  for (const src of modifierSources(ctx, entity)) {
    if (typeof src.modifiers[key] === 'number') m *= src.modifiers[key];
  }
  return m;
}

/** Sum of per-stack adders for `key` ('attackDamageAdd', 'blockAdd'). */
export function getAdd(ctx, entity, key) {
  knownModifier(key);
  let a = 0;
  for (const src of modifierSources(ctx, entity)) {
    if (typeof src.modifiers[key] === 'number') a += src.modifiers[key] * src.stacks;
  }
  return a;
}

/** True if any status/stance on the entity sets boolean modifier `key`. */
export function getFlag(ctx, entity, key) {
  knownModifier(key);
  for (const src of modifierSources(ctx, entity)) {
    if (src.modifiers[key] === true) return true;
  }
  return false;
}

/** Max declared numeric value for `key` (e.g. blockCap), or null if none. */
export function getCap(ctx, entity, key) {
  knownModifier(key);
  let cap = null;
  for (const src of modifierSources(ctx, entity)) {
    if (typeof src.modifiers[key] === 'number') {
      cap = cap == null ? src.modifiers[key] : Math.max(cap, src.modifiers[key]);
    }
  }
  return cap;
}

/** True if ANY living combatant carries boolean modifier `key`. */
export function anyCombatantFlag(ctx, key) {
  knownModifier(key);
  if (ctx.player && ctx.player.alive && getFlag(ctx, ctx.player, key)) return true;
  for (const e of ctx.enemies || []) {
    if (e.alive && getFlag(ctx, e, key)) return true;
  }
  return false;
}

export function statusDefinition(ctx, id, holder = null) {
  return fixCoreStatusDefinition(ctx, id, ctx.registries.statuses.get(id), holder);
}
/**
 * ExpireBreakStatuses(ctx, entity) — the statuses a Poise break added last until the start of the owner's next turn (owner, 2026-11-18, 3a). The break records
 * whether the owner's turn start for its round had already happened: if not (an enemy broken in the player's phase, or by another enemy's action before its own
 * turn), the next turn start is this round's; if so, it is the next round's.
 * Broken itself (the lost action) runs on to EndBrokenWhenDue.
 */
export function ExpireBreakStatuses(ctx, entity) {
  const record = entity?.broken;
  if (!record?.statusGrants) return;
  if (record.ownerTurnStarted && !((ctx.turn || 0) > record.since)) return;
  RemoveBreakGrants(ctx, entity, record.statusGrants);
  delete record.statusGrants;
}

// A feature loseStacks rule, or the shared stack decay, takes stacks at its owner's turn start.
function losesStacksAtTurnStart(id, def)
{
  return TURN_START_LOSSES.has(id) || def.decay === PER_TURN_END_DECAY || id === EVADE_STATUS_ID;
}

// Persistent stacks (granted by a Persistent effect) are spared; only the rest are lost.
function loseTurnStartStacks(
  ctx,
  entity,
  id,
  loss,
)
{
  const persistent = entity.statuses[id].persistentStacks || 0;
  const temporary = Math.max(0, getStacks(entity, id) - persistent);
  const lost = Math.min(temporary, loss);
  if (lost <= 0)
  {
    return;
  }
  removeStatus(
    ctx,
    entity,
    id,
    {
      amount: lost,
      reason: TURN_START_REASON,
    },
  );
}

export function decayAtTurnStart(ctx, entity) {
  if (!fixCoreEnabled(ctx) || entity.fixCoreDecayRound === ctx.turn) return;
  ExpireBreakStatuses(ctx, entity);
  entity.fixCoreDecayRound = ctx.turn;
  const amount = fixCoreRules(ctx, entity).statuses.decayAmount;
  for (const id of Object.keys(entity.statuses || {})) {
    const inst = entity.statuses[id], def = statusDefinition(ctx, id);
    if (reachDecaysAtOwnerEnd(ctx, id, def)) continue;
    if (def.decay === 'ownerTurnStart') {
      // Gone entirely at the start of its owner's turn, like Block (Stone Skin).
      removeStatus(ctx, entity, id, { reason: 'ownerTurnStart' });
    } else if (losesStacksAtTurnStart(id, def)) {
      // A feature status loses what its own loseStacks rule says (games/ashenspire/content/features/).
      const loss = TURN_START_LOSSES.get(id) ?? amount;
      loseTurnStartStacks(
        ctx,
        entity,
        id,
        loss,
      );
    } else if (isDurationDecay(def.decay)) {
      inst.duration -= 1;
      if (inst.duration <= 0) removeStatus(ctx, entity, id, { reason: 'expired' });
    }
  }
  syncPoolsAfterStatus(ctx, entity);
}
