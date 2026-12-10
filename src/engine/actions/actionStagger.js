// src/engine/actions/actionStagger.js — the stagger module's ops: poise damage, breaks and staggers.

import { GearProps, GearState } from '../gearReceipt.js';
import { GearHitRiders } from '../../model/gearEffects.js';
import {
    fixCoreEnabled,
    fixCoreStaggeredRules,
    fixCoreStaggeredStance,
    FixCoreBrokenRules,
    FixCoreWeaponPoiseRules,
} from '../../model/fixCoreMechanics.js';
import { BreakCombatant } from '../brokenRule.js';
import { applyProposalPlan } from '../proposalStatusRuntime.js';
import {
    SpellPoiseMultiplier,
    configuredCombat,
    configuredModule,
} from '../gameProfileCombat.js';
import { DefendPoiseFloor, HeldStance } from '../stanceBenefits.js';
import { OnPoiseBreak } from '../elementIdentity.js';
import { weaknessesActive } from '../weaknesses.js';
import { WEAKNESS_MANA, WEAKNESS_STAMINA } from '../../model/enemyWeaknessRules.js';
import { CounterStackRule } from '../counterRule.js';
import { rollD20Check } from '../d20Chance.js';
import { PoiseEnabled } from '../../model/simpleCombatFlags.js';
import { stanceRulesFor } from '../../model/stanceRules.js';
import { allocateInteger } from '../../model/combatRules.js';
import * as statuses from '../../framework/statusSemantics.js';
import * as Ratings from '../combatRatings.js';
import * as Matchups from '../combatMatchups.js';
import { creditKnowledgeImpact } from '../enemyKnowledge.js';
import * as Control from '../combatStatusControl.js';
import { SeatOf as seatOf } from './actionHp.js';


// One stagger per target per round (stances.staggerLimitPerTargetPerRound), whether a Poise break or an
// advantage interrupt earns it. Records the stagger and returns true while the round's limit is not used up.
// A Poise break (owner D13: repeat breaks stack Vulnerable) always staggers but still counts against the round.
function claimStagger(ctx, target) {
  const limit = configuredModule(ctx, 'stances')?.staggerLimitPerTargetPerRound ?? 1;
  const ledger = ctx.gameProfileInterrupts ||= {};
  const key = `${ctx.turn}:${target.id}`;
  if ((ledger[key] || 0) >= limit) return false;
  ledger[key] = (ledger[key] || 0) + 1;
  return true;
}

// A Poise break (owner D13): the owner is Staggered. An enemy's break counts against the round's stagger limit.
function fixCorePoiseBreak(ctx, source, target, carrier = null) {
  // `poiseBreak` marks a Core break that staggers, for the break haptic (fx.enemyPoiseBroken) and the log; Core breaks interrupt
  // nothing. A break the target's Impact protection refuses carries `poiseBreak: false`: the pool broke, nobody was staggered.
  const staggers = !(target.kind === 'enemy' && staggerRefused(ctx, target));
  ctx.emit('poiseBroken', { targetId: target.id, targetKind: target.kind, sourceId: source?.id, poiseBreak: staggers, ...seatOf(ctx, target) });
  if (target.kind === 'enemy') { claimStagger(ctx, target); staggerEnemy(ctx, target, { cause: 'poiseBreak' }); }
  else fixCoreStagger(ctx, target, { cause: 'poiseBreak' });
  OnPoiseBreak(ctx, source, target, ctx.elementHit); // element identity (W25): Burn, Shock, Freeze, Smite
  GearBreakRiders(ctx, source, target, carrier);
}

// Owner, 2026-11-19: gear riders that read the break (a Hammer Smash sends the target back with a Retreat stack only when the hit breaks its Poise).
// Run once per break, through the same plan queue the other hit riders use; the unconditional riders ran with the hit.
function GearBreakRiders(ctx, source, target, carrier) {
  const rules = GearProps(source)?.hitRules;
  if (!rules || !carrier || target.kind !== 'enemy' || !target.alive) return;
  const riders = GearHitRiders(rules, carrier, target, { ...GearState(ctx, source), poiseBreak: true });
  const ids = { sourceId: ctx.playerIdForEntity?.(source) || source.id, targetId: ctx.playerIdForEntity?.(target) || target.id };
  const effects = [
    ...riders.applies.map(b => ({ ...ids, op: 'applyStatus', status: b.status, stacks: b.stacks })),
    ...riders.pushes.map(b => ({ ...ids, op: 'moveEngagement', target: 'enemy', bands: b.bands })),
    ...riders.removes.map(b => ({ ...ids, op: 'removeStatus', target: 'enemy', status: b.status, amount: b.stacks })) ];
  if (effects.length) applyProposalPlan(ctx, { effects }, source, target, carrier);
}

/**
 * Extra Poise damage a card or trigger carries (Smash pressure, a Poise rider) under FixCore: whole numbers,
 * never more than the pool holds; emptying it breaks Poise. Poise absorbed by a hit is spent in the hit itself.
 */
function drainFixCorePoise(ctx, source, target, amount, carrier = null, blockAtHit = 0) {
  const poise = target?.persistentPoise;
  // Owner, 2026-11-18: a player's spell takes `effects.spellPoiseDamageMultiplier` times the Poise damage it deals an enemy (combatDamagePreview.js reads the same factor).
  const mult = FixCoreWeaponPoiseRules(ctx) ? 1 : SpellPoiseMultiplier(configuredModule(ctx, 'effects'), source, target, carrier);
  const n = Math.max(0, Math.floor(amount * mult));
  if (!target?.alive || !(n > 0) || !(poise?.value > 0)) return 0;
  // Owner, 2026-11-17 (theme B): the Poise rider of a physical hit cannot take a Defend-stance target holding Block below the floor either.
  // Poise damage with no card of its own (a relic's or a trigger's, the Forsaken Medallion) is physical and keeps the floor too (owner decision, 2026-11-17).
  // The floor reads the Block held when the hit arrived (the rider follows the hit that may have spent it): SPEC, Owner decisions of 2026-11-17.
  const keep = Math.min(poise.value, DefendPoiseFloor(ctx, target, carrier, HeldStance(target), Math.max(target.block || 0, blockAtHit || 0)));
  const spent = Math.min(poise.value - keep, n);
  if (!(spent > 0)) return 0;
  poise.value -= spent;
  ctx.emit('persistentPoiseChanged', { targetId: target.id, spent, value: poise.value, max: poise.max, source: 'poiseDamage', ...seatOf(ctx, target) });
  if (poise.value === 0 && target.hp > 0) fixCorePoiseBreak(ctx, source, target, carrier);
  return spent;
}

// Owner, 2026-10-31 (SPEC 5.3): the non-damage weakness effects of a landed hit. `damage` was in the receipt; here the hit also
// costs the weak enemy Mana or Stamina, or may stagger it (one stagger per target per round, as every other source).
function applyWeaknessEffects(ctx, source, target, receipt) {
  if (!weaknessesActive(ctx) || receipt.evaded || target.kind !== 'enemy' || !receipt.weaknesses?.length) return;
  const tell = row => ctx.emit('weaknessTriggered', { sourceId: source?.id || null, targetId: target.id, to: row.to, effect: row.effect, amount: row.amount, ...seatOf(ctx, target) });
  for (const row of receipt.weaknesses) {
    if (!target.alive) break;
    if (row.effect === 'damage') { if (receipt.amount > 0) tell(row); }
    else if (row.effect === WEAKNESS_MANA) {
      const lost = Math.min(Math.max(0, target.mana || 0), row.amount);
      if (lost > 0) { target.mana -= lost; ctx.emit('manaLost', { targetId: target.id, amount: lost, source: 'weakness' }); tell(row); }
    } else if (row.effect === WEAKNESS_STAMINA) {
      target.pendingStaminaLoss = (target.pendingStaminaLoss || 0) + row.amount; tell(row);
    } else if (row.effect === 'stagger' && row.amount > 0 && rollD20Check(ctx.rng, 'combatProcs', row.amount).success && claimStagger(ctx, target) && staggerEnemy(ctx, target, { cause: 'weakness' })) tell(row);
  }
}

/**
 * A Poise break staggers an enemy (staggerEnemy, called by the caller after the
 * log has the hit) and costs a player Stamina next turn (breaks.poiseActionLoss,
 * 1 by default). A player is never staggered by Poise: staggerPlayer can apply
 * more than the one Stamina a Poise break costs.
 */
function breakPoise(ctx, source, target) {
  // FixCore (owner D13): the break is the Staggered stance (-SP, +Vulnerable), applied once the break is emitted.
  if (fixCoreEnabled(ctx)) {
    const loss = target.kind === 'player' ? fixCoreStaggeredRules(ctx.fixCoreRules || ctx.gameProfile?.fixCoreRules).staminaLoss : 0;
    if (target.kind === 'player') fixCoreStagger(ctx, target, { cause: 'poiseBreak' });
    // `interrupted` only asks emitBreak to run the stagger; under Core it reports no interrupt (see prepareBreakInterrupt).
    return ['poiseBroken', { targetId: target.id, sourceId: source?.id, staminaLoss: loss, poiseBreak: true, ...(target.kind === 'enemy' ? { interrupted: true } : {}), ...seatOf(ctx, target) }];
  }
  const cost = 1;
  // An enemy is interrupted by interruptForBreak, after the hit's log, and has no Stamina to lose; a player pays here.
  const loss = target.kind === 'player' ? cost : 0;
  if (loss) target.pendingActionLoss = (target.pendingActionLoss || 0) + loss;
  return ['poiseBroken', { targetId: target.id, sourceId: source?.id, staminaLoss: loss, ...(target.kind === 'enemy' ? { interrupted: true } : {}), ...seatOf(ctx, target) }];
}

/**
 * dealPoiseDamage(ctx, enemy, amount) — feed the engine-level poise meter
 * (SPEC §3.7, §4.4). On fill: the enemy's next turn is skipped, any committed
 * delayed move is cancelled (satisfying counterplay), meterFilled +
 * enemyStaggered are emitted, balance.poise.onFill content effects are
 * enqueued (owner = the enemy), and poiseMax grows by balance.poise.growthMult
 * (default 1.25, rounded up) unless growth is disabled.
 */
/**
 * staggerEnemy(ctx, enemy) — break the enemy's next move: cancel what it was
 * winding up, mark the skip, and emit enemyStaggered. One home for the break
 * itself; callers decide HOW it was earned — the poise bar filling
 * (dealPoiseDamage) or a direct proc (the 'stagger' opcode, insanity's row).
 * The direct path deliberately bypasses the bar: a guaranteed break that
 * neither consumes nor grows the poise meter. Returns true when it staggered,
 * false when it refused (dead, or impact-protected). Callers that mean a full
 * Stagger go through breakEnemy below.
 */
/**
 * The FixCore Staggered stance (owner D13), for a player or an enemy: the owner stands in a `staggered` combat
 * stance until its next turn begins, loses staminaLoss SP next turn, and takes vulnerableStacks Vulnerable.
 * Vulnerable's x1.25 is one flat multiplier per owner, so repeat breaks only lengthen it.
 */
function fixCoreStagger(ctx, entity, options = {}) {
  const rules = fixCoreStaggeredRules(ctx.fixCoreRules || ctx.gameProfile?.fixCoreRules);
  // The hit that broke Poise still earns its Counter return: remember the spent Counter for the action's completion (SPEC §17).
  // (Card-stack rule: the charge stays armed while stacks remain, so an armed Counter is remembered too.)
  if (entity?.combatCounter?.charges === 0 || (entity?.combatCounter && CounterStackRule(ctx, entity))) entity.combatCounterStaggered = entity.combatCounter.serial;
  Matchups.clearCombatCounter(entity, ctx);
  // Owner, 2026-11-14: under `poise.breakRule: "broken"` a Poise break (only that cause) makes the owner Broken (brokenRule.js)
  // instead of Staggered; weakness and Smash-advantage staggers keep the stance below.
  const broken = options.cause === 'poiseBreak' ? FixCoreBrokenRules(ctx) : null;
  if (broken) return { cancelledMove: BreakCombatant(ctx, entity, broken) };
  if (rules.stance) {
    entity.combatStance = fixCoreStaggeredStance(entity, rules);
    ctx.emit('combatStanceChanged', { targetId: entity.id, maneuver: 'staggered' });
  }
  if (rules.staminaLoss > 0) {
    if (entity.kind === 'player') entity.pendingActionLoss = (entity.pendingActionLoss || 0) + rules.staminaLoss;
    else entity.pendingStaminaLoss = (entity.pendingStaminaLoss || 0) + rules.staminaLoss;
  }
  if (rules.vulnerableStacks > 0) statuses.applyStatus(ctx, entity, 'vulnerable', rules.vulnerableStacks, entity);
  if (entity.kind === 'player') ctx.emit('playerStaggered', { targetId: entity.id, actionLoss: rules.staminaLoss, statuses: rules.vulnerableStacks > 0 ? { vulnerable: rules.vulnerableStacks } : {},
    ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(entity) } : {}), ...(options.cause ? { cause: options.cause } : {}) });
  return { cancelledMove: null };
}

function staggerRefused(ctx, enemy) {
  return !enemy || enemy.kind !== 'enemy' || !enemy.alive;
}

function staggerEnemy(ctx, enemy, options = {}) {
  if (staggerRefused(ctx, enemy)) return false;
  if (fixCoreEnabled(ctx)) {
    // Owner D13: Staggered is a stance (-1 SP, +1 Vulnerable), not a skipped turn or a stacking status.
    const { cancelledMove } = fixCoreStagger(ctx, enemy, options);
    ctx.emit('enemyStaggered', { targetId: enemy.id, enemyId: enemy.enemyId, cancelledMove, ...(options.cause ? { cause: options.cause } : {}) });
    return true;
  }
  Matchups.clearCombatCounter(enemy, ctx);
  const cancelled = enemy.pendingMove ? enemy.pendingMove.moveId : null;
  enemy.pendingMove = null;
  enemy.skipNextTurn = true;
  enemy.intent = { kind: 'staggered', moveId: null };
  ctx.emit('enemyStaggered', { targetId: enemy.id, enemyId: enemy.enemyId, cancelledMove: cancelled, ...(options.cause ? { cause: options.cause } : {}) });
  return true;
}

/**
 * breakEnemy(ctx, enemy) — the ONE path to a full enemy Stagger (owner
 * decision 2026-10-12, #1): staggerEnemy, then balance.poise.onFill's
 * content effects (the `staggered` status: +50% damage taken, and every
 * card rider gated on it). Both the poise bar filling (dealPoiseDamage) and a
 * direct proc stagger (the 'stagger' opcode, insanity's row) land here, so an
 * Insanity break is the same Stagger a full meter is. Meter growth stays with
 * the bar: the direct path neither consumes nor grows it (SPEC §4.4). Combat
 * ratings change nothing here (owner, 2026-10-12): every enemy break is a full
 * Stagger with onFill.
 */
/**
 * growPoiseMeter(ctx, entity) — after a full Poise fill, the meter's max grows
 * by balance.poise.growthMult (unless a combatant disables growth). Shared by
 * dealPoiseDamage and the status-pressure fill in combatStatusControl, so every
 * full-meter Stagger grows the meter the same way.
 */
function growPoiseMeter(ctx, entity) {
  const cfg = (ctx.registries.balance && ctx.registries.balance.poise) || {};
  const growth = cfg.growthMult != null ? cfg.growthMult : 1.25;
  if (growth === 1 || statuses.anyCombatantFlag(ctx, 'meterMaxGrowthDisabled')) return;
  entity.poiseMeter.max = Math.ceil(entity.poiseMeter.max * growth);
  // COUNTED, not multiplied. A later restamp from the receipt (an armament
  // swap, a restored fight) replays the same rounded steps; one compound
  // multiply would land a point low, because each live fill rounds up
  // before the next (Codex, #1203).
  entity.poiseMeter.growths = (entity.poiseMeter.growths || 0) + 1;
  entity.poiseMeter.growthMult = growth;
}

function breakEnemy(ctx, enemy, origin = { kind: 'meter', id: 'poise', ownerId: enemy?.id }) {
  if (!staggerEnemy(ctx, enemy)) return false;
  // Outside Core 2 (FixCore owns the versioned riders there) the break still
  // runs balance.poise.onFill; the sim's unconfigured fights depend on it.
  if (!fixCoreEnabled(ctx)) {
    const cfg = (ctx.registries.balance && ctx.registries.balance.poise) || {};
    for (const eff of cfg.onFill || []) ctx.enqueue({ effect: eff, source: enemy, owner: enemy, target: enemy,
      meta: origin ? { triggeredBy: origin } : {} });
  }
  return true;
}

/**
 * staggerPlayer(ctx, player) — the player's poise meter filled (plan phase 8,
 * SPEC §13.4k): the NEXT turn opens with balance.stagger.player.actionLoss
 * fewer actions, and each status the row names is applied at its stacks
 * (ordinary decay). The engine names no status; the row does. Emits
 * `playerStaggered` with what it took.
 */
function staggerPlayer(ctx, player) {
  Matchups.clearCombatCounter(player, ctx);
  const cfg = (((ctx.registries.balance || {}).stagger || {}).player) || {};
  const actionLoss = Number.isInteger(cfg.actionLoss) ? cfg.actionLoss : 0;
  const applied = {};
  for (const [status, stacks] of Object.entries(cfg.statuses || {})) {
    if (!(stacks > 0)) continue;
    statuses.applyStatus(ctx, player, status, stacks, null);
    applied[status] = stacks;
  }
  player.pendingActionLoss = (player.pendingActionLoss || 0) + actionLoss;
  // The seat, in co-op: every player entity is `player`, so the receipt
  // names the member as the other player-side events do.
  ctx.emit('playerStaggered', { targetId: player.id, actionLoss, statuses: applied, ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(player) } : {}) });
}

// The Poise a card's own pressure dealt: none while stagger.poise is off, so it never counts as a hit.
function landedPoise(ctx, offered)
{
  return PoiseEnabled(ctx)
    ? Math.max(0, offered)
    : 0;
}

/**
 * dealPoiseDamage(ctx, entity, amount) — an enemy's meter or the PLAYER's
 * (plan phase 8: the player's vessel is real once its max is stamped; an
 * entity with no meter, or a 0 max, takes nothing). A fill Staggers an enemy
 * (staggerEnemy + balance.poise.onFill) or the player (staggerPlayer), and the
 * meter grows by balance.poise.growthMult either way.
 */
function dealPoiseDamage(ctx, entity, amount, { knowledgeMatchup = false, cause = null, source = null, cardId = null, carrier = null, blockAtHit = 0 } = {}) {
  // `source` and `cardId` only name who dealt it in the receipt (an explicit amount never reads the source); `carrier` is the hit it rides on,
  // `blockAtHit` the Block the target held when that hit arrived (the hit may have spent it since).
  if (!PoiseEnabled(ctx))
  {
    return;
  }
  if (configuredCombat(ctx)) { // Core Poise never fills a legacy break meter; extra Poise damage drains the pool.
    if (fixCoreEnabled(ctx)) drainFixCorePoise(ctx, source, entity, amount, carrier, blockAtHit);
    return;
  }
  if (!entity || !entity.alive || (entity.kind !== 'enemy' && entity.kind !== 'player')) return;
  if (!entity.poiseMeter || !(entity.poiseMeter.max > 0)) return;
  const isEnemy = entity.kind === 'enemy';
  // A Poise guard (gainPoise) takes the impact before the meter does.
  const n = Math.max(0, Math.floor(amount)) - Ratings.absorbMeterGuard(entity, 'poise', amount);
  if (n <= 0) return;
  creditKnowledgeImpact(ctx, entity, n, knowledgeMatchup);
  entity.poiseMeter.value += n;
  let guard = 0;
  while (entity.poiseMeter.value >= entity.poiseMeter.max) {
    if (++guard > 100) throw new Error('Poise meter fill loop did not terminate');
    entity.poiseMeter.value -= entity.poiseMeter.max;
    ctx.emit('meterFilled', { targetId: entity.id, meter: 'poise', threshold: entity.poiseMeter.max, ...(!isEnemy && ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(entity) } : {}) });
    if (isEnemy) {
      breakEnemy(ctx, entity);
    } else {
      staggerPlayer(ctx, entity);
    }
    growPoiseMeter(ctx, entity);
  }
}

// ---------------------------------------------------------------------------
// executeAction — the queue interpreter body
// ---------------------------------------------------------------------------

/**
 * Reaction rules version 2: the Poise or Ward a completed card's own effect
 * dealt to a target, kept on its expansion group for Impact and Flux
 * (docs/combat-card-traits-contract.md, "Impact and Flux").
 */
function splitSmashPressure(ctx, action, target, row) {
  if (ctx.combatExpansionVersion !== 2 || action.card?.combatProfile?.maneuver !== 'smash'
    || !['casting', 'spell'].includes(target.combatStance?.maneuver) || !row) return false;
  const group = action.meta.expansionGroup;
  const key = ctx.playerIdForEntity?.(target) || target.id;
  const done = group.smashPressureApplied ||= [];
  if (done.includes(key)) return true;
  done.push(key);
  const total = row.contacts.filter(contact => contact.effect === 'impact').reduce((n, contact) => n + Math.max(0, contact.pressure || 0), 0);
  const amount = Math.ceil(total * Matchups.stancePressureMultiplier(ctx, action.source, target, action.card, row?.receipt?.counterAttack));
  const wardShare = stanceRulesFor(ctx).spellSmashWardShare;
  const [poise, ward] = allocateInteger(amount, [1 - wardShare, wardShare]);
  if (poise > 0) {
    const before = Math.max(0, target.poiseGuard || 0);
    dealPoiseDamage(ctx, target, poise, { carrier: action.card, source: action.source }); // a Smash: it may break a Defend target's last Poise
    trackOwnPressure(ctx, action, target, 'poiseDealt', landedPoise(ctx, poise - (before - Math.max(0, target.poiseGuard || 0))));
  }
  if (ward > 0) { const spent = Control.spendPersistentWard(ctx, target, ward, { sourceId: action.source?.id }); trackOwnPressure(ctx, action, target, 'wardDealt', spent.spent); }
  return true;
}

function trackOwnPressure(ctx, action, target, meter, amount) {
  const group = action.meta?.expansionGroup;
  if (ctx.reactionRulesVersion !== 2 || !group || !target || !(amount > 0)) return;
  const key = ctx.playerIdForEntity?.(target) || target.id;
  const pressure = group.ownPressure ||= {};
  const row = pressure[key] ||= { id: target.id, playerId: ctx.playerIdForEntity?.(target), poiseDealt: 0, wardDealt: 0 };
  row[meter] += amount;
}

export const ClaimStagger = claimStagger;
export const FixCorePoiseBreak = fixCorePoiseBreak;
export const DrainFixCorePoise = drainFixCorePoise;
export const ApplyWeaknessEffects = applyWeaknessEffects;
export const BreakPoise = breakPoise;
export const FixCoreStagger = fixCoreStagger;
export const StaggerEnemy = staggerEnemy;
export const GrowPoiseMeter = growPoiseMeter;
export const BreakEnemy = breakEnemy;
export const StaggerPlayer = staggerPlayer;
export const LandedPoise = landedPoise;
export const DealPoiseDamage = dealPoiseDamage;
export const SplitSmashPressure = splitSmashPressure;
export const TrackOwnPressure = trackOwnPressure;
