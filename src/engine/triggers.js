import * as RangeLineage from './combatRangeLineage.js';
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
import { recordAbilityEvent } from './abilityRiders.js';
import { recordKnowledgeEvent } from './enemyKnowledge.js';
import { spendPersistentWard } from './combatStatusControl.js';
import { dispatchCombatCombos } from './combatExpansionCombos.js';
import { CardTriggerSources, CardTriggersListen } from './cardTriggers.js';
import { ConditionHandlers, NormalizeConditionContext } from './conditionHandlers.js';
import { ConditionValueVocab, ValueSourceHandlers } from './valueSources.js';
import { AssertVocabHandlers, VOCAB_KINDS, VocabEntries } from '../model/ruleVocab.js';
import * as Causes from './causeTracking.js';
import { HasAttributeTriggersForEvent, ScanAttributeTriggers } from './attributeTriggers.js';
import {
  DynamicEntryTriggers,
  HasDynamicEntryTriggers,
} from './dynamicEntryHooks.js';
// A bare side-effect line (nothing here reads it): the production bundle's cyclic modules (the enemy move
// adapter, tactics and reactions) captured their imports in the order this line produced. Keep it.
import './normalPreview.js';

const MAX_EMIT_DEPTH = 64;

// Every condition the vocabulary names must have a handler, or the engine does not load.
const CONDITION_HANDLERS = ConditionHandlers();
AssertVocabHandlers(VOCAB_KINDS.conditions, CONDITION_HANDLERS);
AssertVocabHandlers(VOCAB_KINDS.values, ValueSourceHandlers(), ConditionValueVocab());
const CONDITION_HANDLER_BY_ID = Object.freeze(Object.fromEntries(
  VocabEntries(VOCAB_KINDS.conditions).map((entry) => [entry.id, CONDITION_HANDLERS[entry.handler]]),
));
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
      if (HasDynamicEntryTriggers(ctx, entity, listens)) return true;
    }
    for (const enemy of ctx.enemies || []) if (listens(ctx.registries.enemies.get(enemy.enemyId).phases)) return true;
    if (CardTriggersListen(ctx, type)) return true;
    if (HasAttributeTriggersForEvent(ctx, type)) return true;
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
    for (const row of DynamicEntryTriggers(ctx, owner, key))
    {
      rows.push({
        key: row.key,
        trigger: row.trigger,
      });
    }
    for (const sourceKey of Object.keys(ctx.propertyMounts?.[key] || {}).sort()) {
      let index=0;
      for (const rule of ctx.propertyMounts[key][sourceKey].rules || []) for (const trigger of rule.triggers || []) rows.push({key:`property:${key}:${sourceKey}:${index++}`,trigger});
    }
  }
  if (owner?.kind === 'player') {
    // Live card triggers (a tag's included) schedule through maybeFire too, so the envelope plans them.
    for (const {key: cardKey, trigger} of CardTriggerSources(ctx, null, (entity) => ownerKeyFor(ctx, entity), owner)) rows.push({key: cardKey, trigger});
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
  const schedule = (key, trigger, owner, after, origin, selfCard) => {
    const fire = () => maybeFire(
      ctx,
      key,
      trigger,
      owner,
      event,
      origin,
      rangeCarrier,
      selfCard,
    );
    const fired = ctx.observeRuleNode ? ctx.observeRuleNode(trigger, fire) : fire();
    if (fired) after?.();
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
    for (const row of DynamicEntryTriggers(ctx, entity, ownerKeyFor(ctx, entity)))
    {
      if (row.trigger.on !== event.type)
      {
        continue;
      }
      schedule(row.key, row.trigger, entity, undefined, row.origin);
    }
  }

  // A card's own triggers, live while it sits in a configured zone (cardTriggers.js).
  for (const row of CardTriggerSources(ctx, event.type, (entity) => ownerKeyFor(ctx, entity)))
  {
    schedule(row.key, row.trigger, row.owner, undefined, row.origin, row.card);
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

  // Dynamic attribute triggered rules (`games/ashenspire/content/attributes.json` -> `triggeredRules`).
  ScanAttributeTriggers(ctx, event, owners, rangeCarrier);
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
  for (const row of DynamicEntryTriggers(ctx, entity, oKey, hookName))
  {
    if (row.trigger.on !== hookName)
    {
      continue;
    }
    maybeFire(ctx, row.key, row.trigger, entity, syntheticEvent, row.origin);
  }
  for (const row of CardTriggerSources(ctx, hookName, (own) => ownerKeyFor(ctx, own), entity)) {
    maybeFire(ctx, row.key, row.trigger, entity, syntheticEvent, row.origin, null, row.card);
  }
}

// Gate a trigger through once / limitPerCombat / limitPerTurn / if, then enqueue its effects.
// Returns true if it fired.
function maybeFire(
  ctx,
  key,
  trigger,
  owner,
  event,
  origin = null,
  rangeCarrier = null,
  selfCard = null,
) {
  let st = ctx.triggerState.get(key);
  if (!st) {
    st = { fires: 0, turn: -1, turnFires: 0 };
    ctx.triggerState.set(key, st);
  }
  const combatLimit = trigger.once && trigger.limitPerCombat != null
    ? Math.min(1, trigger.limitPerCombat)
    : (trigger.limitPerCombat ?? (trigger.once ? 1 : null));
  if (combatLimit != null && st.fires >= combatLimit) return false;
  if (st.turn !== ctx.turn) {
    st.turn = ctx.turn;
    st.turnFires = 0;
  }
  if (trigger.limitPerTurn != null && st.turnFires >= trigger.limitPerTurn) return false;

  const target = resolveEventEntity(ctx, event);
  const gateContext = { owner, target, event, selfCard };
  if (trigger.if && !evalPredicate(ctx, trigger.if, gateContext)) return false;

  st.fires += 1;
  st.turnFires += 1;
  const triggerCause = Causes.BeginTriggerCause(ctx, key, origin);
  try {
    enqueueTriggerActions(ctx, key, trigger, owner, event, target, origin, rangeCarrier, selfCard);
  } finally {
    Causes.EndTriggerCause(triggerCause);
  }
  return true;
}

function enqueueTriggerActions(
  ctx,
  key,
  trigger,
  owner,
  event,
  target,
  origin,
  rangeCarrier,
  selfCard,
) {
  const actions=[];
  for (const [effectIndex,eff] of (trigger.do || []).entries()) {
    const inherited=RangeLineage.inheritedRangeAction(ctx,key,owner,event,eff,effectIndex,null,rangeCarrier);
    actions.push({ effect: eff, source: owner, owner, target, ...(inherited ? {card:inherited.carrier} : {}), meta: { event, ...(selfCard ? { selfCard } : {}), ...(inherited ? {rangeSiteBatches:inherited.batches} : {}), ...(origin ? { triggeredBy: { ...origin, ownerId: owner?.id ?? null } } : {}) } });
  }
  for(const action of RangeLineage.acceptIndependentTrigger(ctx,owner,actions,key))ctx.enqueue(action);
}

// Best-effort contextual entity for a trigger's effects: the event's target
// if it names one, else null (effects should declare explicit targets).
export const ResolveEventEntity = (ctx, event) => resolveEventEntity(ctx, event);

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
      ctx.enqueue({
        effect: eff,
        source: enemy,
        owner: enemy,
        target: ctx.player,
        meta: { event },
      });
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
 * evalPredicate(ctx, pred, pctx) -> boolean.
 * pctx = { owner?, source?, target?, card?, meta?, event? }, the evaluation
 * context of the gated effect or trigger. The condition's handler comes from the
 * conditions vocabulary (conditionHandlers.js holds the code).
 */
export function evalPredicate(ctx, pred, pctx = {}) {
  const handler = CONDITION_HANDLER_BY_ID[pred.p];
  if (!handler) {
    throw new Error(`Unknown predicate '${pred.p}'`);
  }
  if (ctx.observeRuleNode)
  {
    return ctx.observeRuleNode(pred, () =>
      handler(ctx, pred, NormalizeConditionContext(pctx), evalPredicate));
  }
  return handler(ctx, pred, NormalizeConditionContext(pctx), evalPredicate);
}

// Sanity: every event name a trigger may declare is in the closed set.
export { TRIGGER_EVENTS };
