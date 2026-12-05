import * as RangeLineage from './combatRangeLineage.js';
import { activeCombatStances, statusStacksWithStance } from './concurrentStances.js';
import { HoldsManeuver } from '../model/stanceTriangle.js';
import { actorRangeKey, rangePairKey } from '../model/combatEngagement.js';
import { RANGES } from '../model/combatRanges.js';
// src/engine/triggers.js — event bus + declarative trigger wiring + predicates
// (SPEC §3.6, §3.9, §3.10)
//
// Relics, powers (statuses), stances, and enemy boss phases all hook the
// engine through one declarative form: { on, if?, do, once?, limitPerTurn? }.
// Triggers REACT to events by enqueueing actions; they never mutate directly
// (SPEC §3.9). Trigger sources are scanned live on every emit, so statuses
// applied mid-combat hook up automatically.
//
// Headless: no document/window/localStorage/timers.

import { TRIGGER_EVENTS } from '../model/schemas.js';
import * as StatusHelpers from '../framework/statusSemantics.js';
import * as Statuses from './statuses.js';
import { abilityMetric, recordAbilityEvent, priorAbilityEntity } from './abilityRiders.js';
import { recordKnowledgeEvent } from './enemyKnowledge.js';
import { spendPersistentWard } from './combatStatusControl.js';
import { dispatchCombatCombos } from './combatExpansionCombos.js';
import { cardTriggerSources, cardTriggersListen } from './cardTriggers.js';
import * as Causes from './causeTracking.js';
// A bare side-effect line (nothing here reads it): the production bundle's cyclic modules (the enemy move
// adapter, tactics and reactions) captured their imports in the order this line produced. Keep it.
import './normalPreview.js';

const MAX_EMIT_DEPTH = 64;
const PLAYER_TARGET_EVENTS = new Set(['damageDealt', 'hpLost', 'healed', 'statusApplied', 'statusExpired']);

/**
 * emitEvent(ctx, type, payload) — append to the event log (and the current
 * dispatch buffer), then scan all trigger sources for matches. Returns the
 * event object. Every event carries { type, ...payload }.
 */
export function emitEvent(ctx, type, payload = {}) {
  const lifecycleCarrier=payload.rangeLifecycleCarrier || ctx.pendingAbilityPlay?.ref;
  if(payload.rangeLifecycleCarrier){payload={...payload};delete payload.rangeLifecycleCarrier;}
  const lifecycle = ['cardPlayed','cardResolved'].includes(type) && lifecycleCarrier?.rangeLineagePlan ? {card:lifecycleCarrier,source:ctx.player,target:ctx.enemies?.find(enemy=>enemy.id===payload.targetId),meta:{}} : null;
  const action = ctx._abilityAction || lifecycle;
  const rangeOrigin = RangeLineage.eventRangeOrigin(ctx,type,payload,action);
  if (rangeOrigin) payload={...payload,rangeOrigin};
  if (action?.card) payload = {
    cardId: action.card.cardId, cardInstanceId: action.card.instanceId, cardType: action.card.type,
    cardTags: action.card.authoredTags || action.card.tags || [], abilityKind: action.card.abilityKind,
    abilityBefore: action.meta?.abilityBefore, abilityEntities: action.meta?.abilityEntities,
    cardTargetsAllEnemies: action.meta?.cardTargetsAllEnemies,
    sourceId: action.source?.id, sourceKind: action.source?.kind, ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(action.source) } : {}),
    ...payload,
  };
  // What caused an effect, for the combat log: the enemy move it belongs to,
  // and the status, stance or property whose trigger enqueued it. Additive.
  // A preparation action (charge-up, Counter priming) runs while the selected
  // move may still be a hidden intent, so it says only `preparing` and never
  // names the move (SPEC §Intent visibility).
  if (action?.meta?.preparing) { if (payload.preparing === undefined) payload = { ...payload, preparing: true }; }
  else if (action?.meta?.moveId && payload.moveId === undefined) payload = { ...payload, moveId: action.meta.moveId };
  if (action?.meta?.triggeredBy && payload.triggeredBy === undefined) payload = { ...payload, triggeredBy: action.meta.triggeredBy };
  // Co-op player entities share id 'player'. Attribute the actual target in
  // the canonical bus so detached transactions and live enemy effects agree.
  // Solo receipts keep their existing shape.
  if (ctx.players && payload.targetId === 'player' && PLAYER_TARGET_EVENTS.has(type)) {
    payload = { ...payload, playerId: payload.playerId ?? payload.targetPlayerId ?? ctx.playerKey };
  }
  const event = { type, ...payload };
  ctx.eventLog.push(event);
  recordAbilityEvent(ctx, type, event);
  if (ctx._buffer) ctx._buffer.push(event);
  recordKnowledgeEvent(ctx, event);
  ctx._emitDepth = (ctx._emitDepth || 0) + 1;
  if (ctx._emitDepth > MAX_EMIT_DEPTH) {
    ctx._emitDepth = 0;
    throw new Error(`Trigger recursion exceeded ${MAX_EMIT_DEPTH} (event '${type}')`);
  }
  const eventCause = Causes.BeginEventCause(ctx, event);
  try {
    dispatchCombatCombos(ctx, event);
    scanTriggers(ctx, event, action?.card);
  } finally {
    Causes.EndEventCause(eventCause);
    ctx._emitDepth -= 1;
  }
  return event;
}

/**
 * Trigger-state key for an entity's own gates (once / limitPerTurn).
 *
 * A multi-seat ctx runs every seat through ONE ctx and every player combat
 * entity carries the same id 'player'. Without a per-seat discriminator, one
 * player's once-per-combat relic/stance/status would consume the gate for the
 * whole party. A multi-seat host sets ctx.playerKey to the active seat id; solo
 * never sets it, so solo keys keep using the entity id exactly as before. Enemies are genuinely shared and
 * keep their own (already unique) entity ids.
 */
function ownerKeyFor(ctx, entity) {
  // A combat that can name seats (co-op) keys by the seat the ENTITY sits in, so an inactive seat's
  // mounts and gates are its own when an event names it (a heal's
  // targetPlayerId); the active seat's key is unchanged, since its entity
  // resolves to the same id ctx.playerKey holds.
  if (typeof ctx.playerIdForEntity === 'function') return ctx.playerIdForEntity(entity) || entity?.id || 'none';
  if (entity && entity.kind === 'player' && ctx.playerKey) return ctx.playerKey;
  return entity ? entity.id : 'none';
}

/** The owner key an entity's trigger gates and property mounts live under. */
export function triggerOwnerKey(ctx, entity) {
  return ownerKeyFor(ctx, entity);
}

/** Conservative listener check: false means this bus cannot enqueue a reaction.
 * Check inactive seats too, so an unknown co-op routing situation takes the
 * ordinary event path. Malformed/custom sources also retain that path.
 *
 * `cardTags`, when given, is the exact cardTags list the event will carry (and
 * it carries no derivedTags). A trigger whose `if` is a cardTagIs, or an `all`
 * holding one, on a tag outside that list cannot pass evalPredicate, so it is
 * not a listener for this event. The Oath rule (oathKept) is on every class
 * mount and asks for an `oath` card on cardPreparing; without this every card
 * price and target read cloned the whole combat, event log included.
 */
export function hasEventTriggers(ctx, type, { cardTags } = {}) {
  const requiredTags = pred => !pred || typeof pred !== 'object' ? []
    : pred.p === 'cardTagIs' && typeof pred.tag === 'string' ? [pred.tag]
    : pred.p === 'all' && Array.isArray(pred.preds) ? pred.preds.flatMap(requiredTags) : [];
  const excluded = row => Array.isArray(cardTags) && requiredTags(row.if).some(tag => !cardTags.includes(tag));
  const listens = rows => rows == null ? false : !Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' || (row.on === type && !excluded(row)));
  try {
    if (ctx.players && !(ctx.players instanceof Map)) return true;
    const players = ctx.players ? [...ctx.players.values()].map(seat => seat.entity) : [ctx.player];
    for (const player of players) {
      if (!player) return true;
      if (player.stanceId && listens(ctx.registries.stances.get(player.stanceId).hooks)) return true;
    }
    for (const sources of Object.values(ctx.propertyMounts || {})) {
      if (!sources || typeof sources !== 'object') return true;
      for (const mount of Object.values(sources)) {
        if (!Array.isArray(mount?.rules)) return true;
        for (const rule of mount.rules) if (!rule || listens(rule.triggers)) return true;
      }
    }
    for (const entity of [...players, ...(ctx.enemies || [])]) {
      if (!entity || !entity.statuses || typeof entity.statuses !== 'object') return true;
      for (const id of Object.keys(entity.statuses)) if (listens(ctx.registries.statuses.get(id).hooks)) return true;
    }
    for (const enemy of ctx.enemies || []) if (listens(ctx.registries.enemies.get(enemy.enemyId).phases)) return true;
    if (cardTriggersListen(ctx, type)) return true;
    return false;
  } catch {
    return true;
  }
}

// The range quote reads the same owned hook sources as the live bus. It does
// not fire predicates or consume gates while reserving possible descendants.
export function rangeHookSources(ctx, owner, additionalStatuses = []) {
  const rows=[], key=ownerKeyFor(ctx,owner);
  if (owner?.kind === 'player') {
    if (owner.stanceId) (ctx.registries.stances.get(owner.stanceId).hooks || []).forEach((trigger,i)=>rows.push({key:`stance:${key}:${owner.stanceId}:${i}`,trigger}));
    for (const sourceKey of Object.keys(ctx.propertyMounts?.[key] || {}).sort()) {
      let index=0;
      for (const rule of ctx.propertyMounts[key][sourceKey].rules || []) for (const trigger of rule.triggers || []) rows.push({key:`property:${key}:${sourceKey}:${index++}`,trigger});
    }
  }
  for (const id of new Set([...Object.keys(owner?.statuses || {}),...additionalStatuses])) {
    const def=ctx.registries.statuses.has?.(id) ? ctx.registries.statuses.get(id) : null;
    (def?.hooks || []).forEach((trigger,i)=>rows.push({key:`status:${key}:${id}:${i}`,trigger}));
  }
  return rows;
}

function scanTriggers(ctx, event, rangeCarrier = null) {
  const player = ctx.player;
  if (!player) return; // run-level contexts have no combat trigger sources
  const pKey = ownerKeyFor(ctx, player);
  const schedule = (key, trigger, owner, after, origin) => {
    const fired = maybeFire(ctx, key, trigger, owner, event, origin, rangeCarrier); if (fired) after?.();
  };

  // A heal names its seat (targetPlayerId), so every seat's mounts hear it
  // — an ally's heal is the ally's.
  const everySeat = ctx.players && ['healed', 'arcaneStagger', 'statusApplied', 'enemyDied'].includes(event.type);
  const owners = everySeat
    ? [...ctx.players.values()].filter((p) => p.entity.alive && p.connected).map((p) => p.entity) : [player];
  // Relics and stances react for their actual owner, including inactive co-op seats.
  for (const player of owners) {
  const pKey = ownerKeyFor(ctx, player);
  // Relics react through the mount path below, not here: plan phase 2 moved
  // their triggers into propertyRules and their carriers are mounted beside the
  // loadout's. What they kept is `relicTriggered`, emitted from the mount scan
  // for a relic-kind source so the relic still flashes (ui/fx.js).

  // Stance hooks (player).
  if (player.stanceId) {
    const stance = ctx.registries.stances.get(player.stanceId);
    (stance.hooks || []).forEach((trig, i) => {
      if (trig.on !== event.type) return;
      schedule(`stance:${pKey}:${player.stanceId}:${i}`, trig, player, undefined, { kind: 'stance', id: player.stanceId });
    });
  }

  // Mounted properties (engine/properties.js) react for their carrier's owner,
  // exactly as a relic does. Source keys are walked SORTED, so a restored
  // snapshot — which re-derives its mounts rather than saving them — fires
  // them in the same order the live fight did. The index runs across the
  // mount's rules in order, so each trigger keeps one stable gate key.
  const mounts = ctx.propertyMounts && ctx.propertyMounts[pKey];
  if (mounts) {
    for (const sourceKey of Object.keys(mounts).sort()) {
      let index = 0;
      // A relic-kind source still announces itself: `relicTriggered` is what
      // ui/fx.js animates, and a relic that stopped flashing when its triggers
      // moved would be a player-visible regression of a pure refactor.
      const relicId = mounts[sourceKey].kind === 'relic' ? mounts[sourceKey].id : null;
      const announce = relicId && event.type !== 'relicTriggered'
        ? () => emitEvent(ctx, 'relicTriggered', { relicId })
        : undefined;
      for (const rule of mounts[sourceKey].rules) {
        for (const trig of rule.triggers || []) {
          const i = index++;
          if (trig.on !== event.type) continue;
          schedule(`property:${pKey}:${sourceKey}:${i}`, trig, player, announce, { kind: mounts[sourceKey].kind || 'property', id: mounts[sourceKey].id ?? sourceKey });
        }
      }
    }
  }
  }

  // Status hooks on every living combatant (owner-relative hooks —
  // ownerTurnStart / ownerTurnEnd — fire via fireOwnerHooks, not here).
  for (const entity of allCombatants(ctx)) {
    if (!entity.alive) continue;
    for (const statusId of Object.keys(entity.statuses)) {
      const def = ctx.registries.statuses.get(statusId);
      (def.hooks || []).forEach((trig, i) => {
        if (trig.on !== event.type) return;
        schedule(`status:${ownerKeyFor(ctx, entity)}:${statusId}:${i}`, trig, entity, undefined, { kind: 'status', id: statusId });
      });
    }
  }

  // A card's own triggers, live while it sits in a configured zone (cardTriggers.js).
  for (const row of cardTriggerSources(ctx, event.type, (entity) => ownerKeyFor(ctx, entity)))
  {
    schedule(row.key, row.trigger, row.owner, undefined, row.origin);
  }


  // Enemy phases hooked on bus events (hpBelowPct phases run via checkPhases).
  for (const enemy of ctx.enemies || []) {
    if (!enemy.alive) continue;
    const def = ctx.registries.enemies.get(enemy.enemyId);
    (def.phases || []).forEach((phase, i) => {
      if (phase.on !== event.type) return;
      firePhase(ctx, enemy, phase, i, event);
    });
  }
}

function allCombatants(ctx) {
  return [ctx.player, ...(ctx.enemies || [])];
}

/**
 * fireOwnerHooks(ctx, entity, hookName) — fire status hooks (and, for the
 * player, stance hooks) declared with on:'ownerTurnStart'|'ownerTurnEnd'
 * for this specific entity. Called by the turn loop (SPEC §4.1).
 */
export function fireOwnerHooks(ctx, entity, hookName) {
  if (!entity.alive) return;
  // Reaction rules version 2: a status's fluxPerTurn is Ward damage to its owner at turn start.
  if (hookName === 'ownerTurnStart' && ctx.reactionRulesVersion === 2) {
    for (const statusId of Object.keys(entity.statuses)) {
      const flux = ctx.registries.statuses.get(statusId)?.fluxPerTurn;
      if (flux > 0 && entity.statuses[statusId]?.stacks > 0) spendPersistentWard(ctx, entity, flux, { sourceId: entity.id, cause: 'flux', statusId });
    }
  }
  const syntheticEvent = { type: hookName, ownerId: entity.id };
  const oKey = ownerKeyFor(ctx, entity);
  for (const statusId of Object.keys(entity.statuses)) {
    const def = ctx.registries.statuses.get(statusId);
    (def.hooks || []).forEach((trig, i) => {
      if (trig.on !== hookName) return;
      maybeFire(ctx, `status:${oKey}:${statusId}:${i}:${hookName}`, trig, entity, syntheticEvent, { kind: 'status', id: statusId });
    });
  }
  if (entity.kind === 'player' && entity.stanceId) {
    const stance = ctx.registries.stances.get(entity.stanceId);
    (stance.hooks || []).forEach((trig, i) => {
      if (trig.on !== hookName) return;
      maybeFire(ctx, `stance:${oKey}:${entity.stanceId}:${i}:${hookName}`, trig, entity, syntheticEvent, { kind: 'stance', id: entity.stanceId });
    });
  }
  for (const row of cardTriggerSources(ctx, hookName, (own) => ownerKeyFor(ctx, own), entity)) {
    maybeFire(ctx, row.key, row.trigger, entity, syntheticEvent, row.origin);
  }
}

// Gate a trigger through once / limitPerTurn / if, then enqueue its effects.
// Returns true if it fired.
function maybeFire(ctx, key, trigger, owner, event, origin = null, rangeCarrier = null) {
  let st = ctx.triggerState.get(key);
  if (!st) {
    st = { fires: 0, turn: -1, turnFires: 0 };
    ctx.triggerState.set(key, st);
  }
  if (trigger.once && st.fires > 0) return false;
  if (st.turn !== ctx.turn) {
    st.turn = ctx.turn;
    st.turnFires = 0;
  }
  if (trigger.limitPerTurn != null && st.turnFires >= trigger.limitPerTurn) return false;

  const target = resolveEventEntity(ctx, event);
  if (trigger.if && !evalPredicate(ctx, trigger.if, { owner, target, event })) return false;

  st.fires += 1;
  st.turnFires += 1;
  const triggerCause = Causes.BeginTriggerCause(ctx, key, origin);
  try {
    enqueueTriggerActions(ctx, key, trigger, owner, event, target, origin, rangeCarrier);
  } finally {
    Causes.EndTriggerCause(triggerCause);
  }
  return true;
}

function enqueueTriggerActions(ctx, key, trigger, owner, event, target, origin, rangeCarrier) {
  const actions=[];
  for (const [effectIndex,eff] of (trigger.do || []).entries()) {
    const inherited=RangeLineage.inheritedRangeAction(ctx,key,owner,event,eff,effectIndex,null,rangeCarrier);
    actions.push({ effect: eff, source: owner, owner, target, ...(inherited ? {card:inherited.carrier} : {}), meta: { event, ...(inherited ? {rangeSiteBatches:inherited.batches} : {}), ...(origin ? { triggeredBy: { ...origin, ownerId: owner?.id ?? null } } : {}) } });
  }
  for(const action of RangeLineage.acceptIndependentTrigger(ctx,owner,actions,key))ctx.enqueue(action);
}

// Best-effort contextual entity for a trigger's effects: the event's target
// if it names one, else null (effects should declare explicit targets).
function resolveEventEntity(ctx, event) {
  if (event.targetPlayerId && ctx.players) return ctx.players.get(event.targetPlayerId)?.entity || null;
  const id = event.targetId || event.enemyId || null;
  if (!id) return null;
  return findEntity(ctx, id);
}

export function findEntity(ctx, id) {
  if (ctx.player && ctx.player.id === id) return ctx.player;
  for (const e of ctx.enemies || []) {
    if (e.id === id) return e;
  }
  return null;
}

/**
 * checkPhases(ctx) — evaluate hpBelowPct boss/enemy phases (SPEC §3.6, §4.6).
 * Called after any HP change. hpBelowPct phases default to once:true (a phase
 * change is a one-way door); set once:false explicitly to re-fire.
 */
export function checkPhases(ctx) {
  for (const enemy of ctx.enemies || []) {
    if (!enemy.alive) continue;
    const def = ctx.registries.enemies.get(enemy.enemyId);
    (def.phases || []).forEach((phase, i) => {
      if (phase.on !== 'hpBelowPct') return;
      if (enemy.hp > (enemy.maxHp * phase.pct) / 100) return;
      firePhase(ctx, enemy, phase, i, { type: 'hpBelowPct', targetId: enemy.id });
    });
  }
}

function firePhase(ctx, enemy, phase, index, event) {
  const key = `phase:${enemy.id}:${index}`;
  const once = phase.once !== false; // default once for phases
  let st = ctx.triggerState.get(key);
  if (!st) {
    st = { fires: 0, turn: -1, turnFires: 0 };
    ctx.triggerState.set(key, st);
  }
  if (once && st.fires > 0) return;
  if (phase.if && !evalPredicate(ctx, phase.if, { owner: enemy, target: ctx.player, event })) return;
  st.fires += 1;
  const phaseCause = Causes.BeginTriggerCause(ctx, key, { kind: 'phase', id: enemy.enemyId });
  try {
    for (const eff of phase.do || []) {
      ctx.enqueue({ effect: eff, source: enemy, owner: enemy, target: ctx.player, meta: { event } });
    }
  } finally {
    Causes.EndTriggerCause(phaseCause);
  }
  for (const moveId of phase.unlockMoves || []) {
    if (!enemy.unlockedMoves.includes(moveId)) enemy.unlockedMoves.push(moveId);
  }
}

// ---------------------------------------------------------------------------
// Predicates (SPEC §3.6, closed set, combinable)
// ---------------------------------------------------------------------------

/**
 * evalPredicate(ctx, pred, pctx) → boolean.
 * pctx = { owner?, source?, target?, card?, meta?, event? } — the evaluation
 * context of the gated effect or trigger.
 */
/**
 * The skill ledger a gate reads for `owner`: in co-op the seat that owns the
 * carrier (its own copy of run.skills), else the combat's — the active seat's
 * in co-op, the one player's in solo.
 */
function ledgerFor(ctx, owner) {
  if (owner && ctx.players instanceof Map && typeof ctx.playerIdForEntity === 'function') {
    const id = ctx.playerIdForEntity(owner);
    const seat = id ? ctx.players.get(id) : null;
    if (seat && seat.skills) return seat.skills;
  }
  return ctx.skills;
}

export function evalPredicate(ctx, pred, pctx = {}) {
  switch (pred.p) {
    case 'turnMetric': {
      const owner = pctx.owner || pctx.source || ctx.player;
      const metric = { ...pred, cardId: pred.cardId === 'event' ? pctx.event?.cardId || pctx.card?.cardId : pred.cardId };
      const value = abilityMetric(owner, metric, pred.snapshot === 'current' ? undefined : pctx.meta?.abilityBefore || pctx.event?.abilityBefore);
      return (pred.atLeast === undefined || value >= pred.atLeast)
        && (pred.atMost === undefined || value <= pred.atMost);
    }
    case 'chargeAvailable':
      return !!(pctx.owner || pctx.source || ctx.player)?.abilityRiders?.charges?.[pred.key];
    case 'eventChargeConsumed':
      return pctx.event?.type === 'cardChargeConsumed' && pctx.event.keys?.includes(pred.key);
    case 'eventDiscardExplicit':
      return pctx.event?.type === 'cardDiscarded' && pctx.event.explicit === true && ['effect', 'chosen', 'random'].includes(pctx.event.reason);
    case 'enemyKilledWithStatus': {
      const status = pctx.event?.targetStatusesBefore?.[pred.status];
      return pctx.event?.type === 'enemyDied' && (status?.meter?.value ?? status?.stacks ?? 0) > 0;
    }
    case 'enemyNegativeStatusNew':
      return pctx.event?.type === 'statusApplied' && pctx.event.sourceKind === 'enemy' && pctx.event.wasAbsent === true && pred.statuses.includes(pctx.event.status)
        && (pctx.event.targetPlayerId && ctx.playerIdForEntity ? pctx.event.targetPlayerId === ctx.playerIdForEntity(pctx.owner) : pctx.event.targetId === pctx.owner?.id);
    case 'cardAbilityKindIs':
      return (pctx.card?.abilityKind || pctx.event?.abilityKind) === pred.kind;
    case 'cardTargetsAllEnemies': {
      if (pctx.card?.targetsAllEnemies != null) return pctx.card.targetsAllEnemies;
      if (pctx.event?.cardTargetsAllEnemies != null) return pctx.event.cardTargetsAllEnemies;
      const id = pctx.card?.cardId || pctx.event?.cardId;
      const def = id && ctx.registries.cards.get(id);
      return !!def?.effects?.some(effect => effect.op === 'damage' && effect.target === 'allEnemies');
    }
    case 'resourcePaid':
      return (pctx.meta?.[pred.resource === 'mana' ? 'manaSpent' : 'staminaSpent'] || 0) >= (pred.amount ?? 1);
    case 'inStance': {
      const current = pred.of ? resolveOf(ctx, pctx, pred.of) : ctx.player;
      const ent = pred.snapshot ? priorAbilityEntity(ctx, current, pctx.meta || pctx.event) : current;
      return entityInStance(ctx, ent, pred.stance);
    }
    case 'atRange':
      return engagedBand(ctx, pctx.owner || pctx.source || ctx.player, resolveOf(ctx, pctx, pred.of || 'target')) === RANGES.indexOf(pred.range);
    case 'hasStatus': {
      if (pred.of === 'allEnemies') return ctx.enemies.map(entity => pred.snapshot ? priorAbilityEntity(ctx, entity, pctx.meta || pctx.event) : entity).some(entity => entity.alive && statusStacksWithStance(ctx, entity, pred.status) >= (pred.atLeast ?? 1));
      const current = resolveOf(ctx, pctx, pred.of);
      const ent = pred.snapshot ? priorAbilityEntity(ctx, current, pctx.meta || pctx.event) : current;
      const atLeast = pred.atLeast != null ? pred.atLeast : 1;
      return ent != null && statusStacksWithStance(ctx, ent, pred.status) >= atLeast;
    }
    case 'hasBlock': {
      const current = resolveOf(ctx, pctx, pred.of);
      const ent = pred.snapshot ? priorAbilityEntity(ctx, current, pctx.meta || pctx.event) : current;
      return ent != null && ent.block > 0;
    }
    case 'hpBelowPct': {
      const current = resolveOf(ctx, pctx, pred.of);
      const ent = pred.snapshot ? priorAbilityEntity(ctx, current, pctx.meta || pctx.event) : current;
      return ent != null && ent.hp <= (ent.maxHp * pred.pct) / 100;
    }
    case 'firstCardThisTurn': {
      const meta = pctx.meta || {};
      if (meta.ordinalThisTurn != null) return meta.ordinalThisTurn === 1;
      return ctx.player.counters.cardsPlayedThisTurn === 0;
    }
    case 'firstAttackThisCombat': {
      const meta = pctx.meta || {};
      if (meta.attackOrdinal != null) return meta.attackOrdinal === 1;
      return ctx.player.counters.attacksPlayedThisCombat === 0;
    }
    case 'cardTagIs': {
      // The card's own tags ∪ the snapshot's derived tags (plan phase 3c).
      // `pctx.card` is the action's card snapshot; the cardPlayed event carries
      // the same two lists for the triggers that fire on it. A tag the grip
      // derived (equipment.dualWield) answers here and appears on no card row.
      // `authoredTags` where the snapshot carries them: a foundation carrier
      // rewrites `tags` into the resolved attack tags (a Defend inherits the
      // sword's `blade`), and the question here is what the CARD says.
      const lists = pctx.card
        ? [pctx.card.authoredTags ?? pctx.card.tags, pctx.card.derivedTags]
        : pctx.event ? [pctx.event.cardTags, pctx.event.derivedTags] : [];
      return lists.some((list) => Array.isArray(list) && list.includes(pred.tag));
    }
    case 'entityTagIs': {
      const entity = resolveOf(ctx, pctx, pred.of || 'target');
      return entityTagsOf(ctx, entity).includes(pred.tag);
    }
    case 'cardTypeIs': {
      // `card.type` and `event.cardType` are the card's KIND (model/tree.js
      // cardKind), set where the card ref and the cardPlayed receipt are built
      // — the predicate's authored word (attack, skill, …) is compared against
      // the tag the card carries, never against def.type.
      if (pctx.card) return pctx.card.type === pred.type;
      return !!pctx.event && pctx.event.cardType === pred.type;
    }
    case 'eventIsAttack':
      return !!pctx.event && pctx.event.isAttack === true;
    case 'hpDamagePositive':
      return pctx.event?.type === 'damageDealt' && pctx.event.amount > pctx.event.blocked;
    case 'healPositive':
      return pctx.event?.type === 'healed' && pctx.event.amount > 0;
    case 'manaPositive':
      return pctx.event?.type === 'manaRestored' && pctx.event.amount > 0;
    // A seat id on the event names the seat, whenever the combat can name
    // seats (co-op, with or without a foundation ruleset): every player
    // entity is id 'player', so the bare id cannot tell an ally from the owner.
    case 'eventSourceIsOwner':
      if (pctx.event?.sourcePlayerId && typeof ctx.playerIdForEntity === 'function') return pctx.event.sourcePlayerId === ctx.playerIdForEntity(pctx.owner);
      return !!pctx.event && !!pctx.owner && pctx.event.sourceId === pctx.owner.id;
    case 'eventTargetIsOwner':
      if (pctx.event?.targetPlayerId && typeof ctx.playerIdForEntity === 'function') return pctx.event.targetPlayerId === ctx.playerIdForEntity(pctx.owner);
      return !!pctx.event && !!pctx.owner && pctx.event.targetId === pctx.owner.id;
    case 'eventStatusIs':
      return !!pctx.event && pctx.event.status === pred.status;
    case 'everyNthCardThisCombat': {
      const meta = pctx.meta || {};
      const ordinal = meta.ordinalThisCombat != null ? meta.ordinalThisCombat : ctx.player.counters.cardsPlayedThisCombat;
      return ordinal > 0 && ordinal % pred.n === 0;
    }
    case 'random':
      return ctx.rng.float('misc') * 100 < pred.pct;
    // Progression gates (plan phase 1a). They read the skill and class ledger
    // that phase 4 adds to run state. Until that ledger exists no level has
    // been reached, so both answer false rather than guessing its shape — a
    // property branch gated on them is inert, never half-live.
    case 'skillLevelAtLeast': {
      // The ledger the combat was handed (plan phase 4a): a copy of run.skills,
      // the OWNER's own in co-op.
      const skills = ledgerFor(ctx, pctx.owner);
      const row = skills && skills[pred.skill];
      return (row && Number.isInteger(row.level) ? row.level : 0) >= pred.level;
    }
    case 'classLevelAtLeast': {
      if ((pctx.owner || ctx.player)?.classUnequipped) return false;
      const classId = pctx.owner && pctx.owner.classId ? pctx.owner.classId : (ctx.player && ctx.player.classId);
      const skills = ledgerFor(ctx, pctx.owner);
      const row = skills && classId ? skills[`class:${classId}`] : null;
      return (row && Number.isInteger(row.level) ? row.level : 0) >= pred.level;
    }
    case 'all':
      return pred.preds.every((sub) => evalPredicate(ctx, sub, pctx));
    case 'any':
      return pred.preds.some((sub) => evalPredicate(ctx, sub, pctx));
    case 'not':
      return !evalPredicate(ctx, pred.pred, pctx);
    default:
      throw new Error(`Unknown predicate '${pred.p}'`);
  }
}

const COMBAT_STANCE_ALIASES = Object.freeze({ prepared: 'casting', defense: 'defend' });

/**
 * Whether `entity` holds `stance`: a class stance id, or a combat stance (attack, smash, sweep, counter, defend,
 * casting/prepared, staggered). `idle` is no combat stance at all; the `neutral` placeholder counts as none.
 */
function entityInStance(ctx, entity, stance) {
  if (!entity) return false;
  // A card preview's view of an enemy whose intent is not read hides its stance (combat.js previewCard): unknown is no stance at all, Idle included.
  if (entity.combatStanceUnknown) return entity.stanceId === stance;
  const combatStances = activeCombatStances(ctx, entity).filter(row => row?.maneuver && row.maneuver !== 'neutral');
  if (stance === 'idle') return combatStances.length === 0;
  const wanted = COMBAT_STANCE_ALIASES[stance] || stance;
  const rowMatches = row => HoldsManeuver(ctx, row, wanted)
    || HoldsManeuver(ctx, row, stance)
    || row.maneuver === 'prepared' && wanted === 'casting';
  return entity.stanceId === stance || combatStances.some(rowMatches);
}

/**
 * The engagement band (0 melee, 1 reach, 2 ranged) between two opposing combatants, or -1 without both.
 * A fight without range mechanics (no range state, or range turned off) has no distance: every pair is melee.
 */
function engagedBand(ctx, from, to) {
  if (!from || !to) return -1;
  if (!ctx.rangeState?.policy?.enabled) return 0;
  const band = ctx.rangeState.engagements?.[rangePairKey(actorRangeKey(ctx, from), actorRangeKey(ctx, to))];
  return Number.isInteger(band) ? band : 0;
}

// An enemy's tags come from its definition; other entities carry none.
function entityTagsOf(ctx, entity) {
  const def = entity?.enemyId ? ctx.registries.enemies.get(entity.enemyId) : null;
  return def?.tags || [];
}

function resolveOf(ctx, pctx, of) {
  switch (of) {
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
      throw new Error(`Predicate 'of' ref '${of}' is not resolvable (use self/owner/player/enemy/target)`);
  }
}

// Sanity: every event name a trigger may declare is in the closed set.
export { TRIGGER_EVENTS };
