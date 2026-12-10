// src/engine/actions/actionDefenses.js — the defenses module's ops: Block, barrier, ward and guard stacks.

import { ChannelWeight } from '../../model/damageChannels.js';
import { GearGainBonus } from '../gearReceipt.js';
import { stanceEffectiveness } from '../../model/stanceRules.js';
import { FightMagicShare } from '../../model/elementIdentityRules.js';
import {
    fixCoreEnabled,
    fixCoreWardDisabled,
    fixCorePierceRules,
} from '../../model/fixCoreMechanics.js';
import { fixCoreRules } from '../../model/fixCoreRulesCache.js';
import { configuredCombat, configuredModule } from '../gameProfileCombat.js';
import { BlockGainMultiplier } from '../stanceBenefits.js';
import { FluxMultiplier } from '../elementFlux.js';
import {
    TriangleBlockMultiplier,
    TriangleBlockFlat,
    TriangleBlockEffect,
} from '../triangleBlock.js';
import { ApplyMatchupStacks } from '../matchupStacks.js';
import {
    gainCounterStacks,
    CounterStackGrant,
    gainReflectStacks,
} from '../guardStacks.js';
import { CombatRatingsEnabled } from '../../model/simpleCombatFlags.js';
import { CombatScalingValue } from '../../model/derivedStats.js';
import { COMBAT_SCALING_CHANNEL, EntityScalingInputs } from '../../model/combatScaling.js';
import {
    ApplyEntityModifiers,
    EffectiveEntityAttributes,
    MODIFIER_TARGET,
} from '../../model/entityModifiers.js';
import { allocateInteger } from '../../model/combatRules.js';
import * as statuses from '../../framework/statusSemantics.js';
import * as Triggers from '../triggers.js';
import { usesSingleBreakMeter } from '../../model/breakMeter.js';
import * as Ratings from '../combatRatings.js';
import { ratingValue, isMagicalAttack } from '../../model/combatRatings.js';
import { reconcileWardBlock, wardBlockReceipt } from '../../model/blockPresentation.js';
import { spellDefenseSplit } from '../../model/spellDefense.js';
import * as Control from '../combatStatusControl.js';
import { syncWardMaximum, syncPoiseMaximum } from '../combatPools.js';
import { ResolveTargets as resolveTargets, EvalNum as evalNum } from './actionTargets.js';
import { SeatOf as seatOf } from './actionHp.js';


/**
 * Barrier (SPEC 4.1a) is a stacked status: each stack is +5 maximum and current Poise, and one stack is lost per
 * turn. The `gainBarrier` opcode, a stance's entry protection and an enemy move's `barrier` all add `base`
 * stacks, one per point (owner, 2026-11-01); a stack count is not scaled by ratings.
 */
function gainBarrier(ctx, entity, base, card = null) {
  if (!entity?.alive) return 0;
  return gainBarrierAmount(ctx, entity, Math.max(0, Math.floor(base)), card);
}

function gainBarrierAmount(ctx, entity, amount, card = null) {
  if (!(amount > 0)) return 0;
  statuses.applyStatus(ctx, entity, 'barrier', amount, null);
  ctx.emit('barrierGained', { targetId: entity.id, amount, total: entity.statuses.barrier?.stacks || 0, ...(card?.logSource ? { source: card.logSource } : {}), ...seatOf(ctx, entity) });
  return amount;
}

// A spell's Ward share (the `block` opcode's split) refills the Ward pool; what is past a full pool becomes Barrier stacks, one per point.
function refillWardShare(ctx, entity, amount, card = null) {
  if (entity.persistentWard && ctx.combatExpansionVersion === 2) {
    syncWardMaximum(ctx, entity);
    const granted = Control.restorePersistentWard(ctx, entity, amount, { source: 'card', modifierPercent: 0 });
    return (granted.restored || 0) + (granted.missingRecovered || 0) + (granted.barrier || 0);
  }
  return gainBarrierAmount(ctx, entity, amount, card);
}

/**
 * The Ward maximum follows the live Ward rating (a power or status that raises
 * Ward raises it). A rise adds the same amount to current Ward; a fall clamps.
 */
function restoreExpandedWard(ctx, entity, nominal, options = {}) {
  syncWardMaximum(ctx, entity);
  return Control.restorePersistentWard(ctx, entity, nominal, { source: 'card', ...options });
}

// Damage routing. A hit is split into a MAGIC part, which Barrier and Ward take,
// and a PHYSICAL part, which Block and then Poise take. A contact's magic share
// comes from its own override, else its damage type (0 for slashing, piercing and
// blunt; 1 for fire, frost, lightning, sacred and decay; arcane's 0.5 or a tuned row),
// and only a hit with no damage type falls back to its camp. So a spell-camp card that
// deals physical damage routes that damage like any physical hit. Card camp still decides
// non-damage things (Ward-first Barrier gains, mana, tags).
// The routing rule lives in model/combatRatings.js (magicShareOf) so the card face reads the same split.
function contactMagicShare(ctx, profile) {
  return FightMagicShare(ctx, profile);
}

// Owner, 2026-11-18: `effects.blockGainMultiplier` scales every configured Block gain, both sides (the live Block preview calls computeBlockGain).
const BlockGainScale = ctx => { const m = configuredModule(ctx, 'effects')?.blockGainMultiplier; return Number.isFinite(m) && m >= 0 ? m : 1; };
// Owner, 2026-11-20: each Dexterity stack (a `blockAdd` status) adds `effects.statusBlockWeight` Block to every Block CARD played after it
// (a player card or an enemy move card), after the scale, so +1 Dexterity is +1 Block on the next card. Protection that is not a played
// card gets none: Defend-stance turn protection, the Dodge Roll guard, a power's or status's `block`, a Counter's Ward share, a synthetic
// stance-entry guard (#2912 review). Absent (profiles saved before) = 0: the status added nothing.
const PlayedBlockCard = card => !!card && !card.syntheticDefense && !card.combatReaction && !card.skipRatingBonus && !!(card.cardId || card.moveId);
const StatusBlockAdd = (ctx, entity, card) => {
  if (!PlayedBlockCard(card)) return 0;
  const w = configuredModule(ctx, 'effects')?.statusBlockWeight;
  return Number.isFinite(w) && w > 0 ? Math.floor(statuses.getAdd(ctx, entity, 'blockAdd') * w) : 0;
};

// Stance Block bonuses (stanceBenefits.js) and the triangle's defend winner multiply here.
function configuredBlockGain(ctx, entity, base, card)
{
  if (!configuredModule(ctx, 'defenses')?.include?.includes('block'))
  {
    return 0;
  }
  const dr = !CombatRatingsEnabled(ctx)
    ? 0
    : fixCoreEnabled(ctx)
      ? ratingValue(ctx, entity, 'dr')
      : entity?.ratings?.dr || 0;
  const cardTags = [...(card?.authoredTags || []), ...(card?.tags || [])];
  const blockCheck = (pred) => Triggers.evalPredicate(ctx, pred, { owner: entity, ...(card?.cardId || cardTags.length ? { card } : {}), event: { cardTags } });
  const scalingInputs = EntityScalingInputs(ctx, entity);
  const effectiveAttrs = EffectiveEntityAttributes(ctx, entity, scalingInputs.attributes, blockCheck);
  const scalingBlock = card?.syntheticDefense
    ? 0
    : CombatScalingValue(ctx, COMBAT_SCALING_CHANNEL.block, effectiveAttrs, scalingInputs.level);
  const preMod = base + dr * ChannelWeight(configuredModule(ctx, 'effects'), 'dr') + scalingBlock;
  const rated = card?.syntheticDefense
    ? preMod
    : ApplyEntityModifiers(ctx, entity, MODIFIER_TARGET.blockGained, preMod, blockCheck);
  const scaled = rated
    * stanceEffectiveness(ctx, entity, card)
    * BlockGainMultiplier(ctx, entity, card)
    * FluxMultiplier(ctx, entity, card)
    * BlockGainScale(ctx)
    * TriangleBlockMultiplier(ctx, entity, card);
  const added = StatusBlockAdd(ctx, entity, card) + TriangleBlockFlat(ctx, entity, card);
  return Math.max(0, Math.floor(scaled) + added);
}
/**
 * computeBlockGain(ctx, entity, base) → final integer block gain:
 * base + the eligible rating bonus + per-stack 'blockAdd' modifiers,
 * × 'blockGainedMult' modifiers (DR scales spell Block, PR scales spell Ward),
 * floored, min 0 (SPEC §4.2). Pure. Cap NOT applied here.
 */
function computeBlockGain(ctx, entity, base, card = null) {
  if (configuredCombat(ctx)) return configuredBlockGain(ctx, entity, base, card);
  const split = computeSpellDefenseGain(ctx, entity, base, card);
  if (split) return split.block + split.ward;
  const ratingAdd = CombatRatingsEnabled(ctx) ? Ratings.cardRatingBonus(ctx, entity, card, 'block', base) : 0;
  const cardTags = [...(card?.authoredTags || []), ...(card?.tags || [])];
  const blockCheck = (pred) => Triggers.evalPredicate(ctx, pred, { owner: entity, ...(card?.cardId || cardTags.length ? { card } : {}), event: { cardTags } });
  const scalingInputs = EntityScalingInputs(ctx, entity);
  const effectiveAttrs = EffectiveEntityAttributes(ctx, entity, scalingInputs.attributes, blockCheck);
  const scalingBlock = card?.syntheticDefense
    ? 0
    : CombatScalingValue(ctx, COMBAT_SCALING_CHANNEL.block, effectiveAttrs, scalingInputs.level);
  const preMod = base + ratingAdd + scalingBlock;
  const modified = card?.syntheticDefense
    ? preMod
    : ApplyEntityModifiers(ctx, entity, MODIFIER_TARGET.blockGained, preMod, blockCheck);
  let amt = modified + statuses.getAdd(ctx, entity, 'blockAdd');
  amt *= statuses.getMult(ctx, entity, 'blockGainedMult') * stanceEffectiveness(ctx, entity, card);
  amt = Math.floor(amt);
  return amt < 0 ? 0 : amt;
}

/**
 * The exact parts both execution and live card previews consume. Split the
 * base protection once, add DR only to Block and PR only to Ward, then apply
 * guard modifiers while retaining the old once-floored total.
 */
function computeSpellDefenseGain(ctx, entity, base, card = null) {
  if (ctx.combatExpansionVersion !== 2 || !spellDefenseSplit(card, base)) return null;
  const add = statuses.getAdd(ctx, entity, 'blockAdd');
  const parts = spellDefenseSplit(card, base + add);
  const bonus = CombatRatingsEnabled(ctx)
    ? Ratings.spellDefenseRatingBonuses(ctx, entity, card, base)
    : { block: 0, ward: 0 };
  const nominalBlock = parts.block + bonus.block;
  const nominalWard = parts.ward + bonus.ward;
  // Owner, 2026-11-18: a spell's Block and Ward split takes `effects.blockGainMultiplier` on its total, as every other configured Block gain does.
  const total = Math.max(0, Math.floor((base + add + bonus.block + bonus.ward)
    * statuses.getMult(ctx, entity, 'blockGainedMult') * (configuredCombat(ctx) ? BlockGainScale(ctx) : 1)));
  if (!(total > 0)) return { block: 0, ward: 0 };
  // A negative Block add may exceed the base, but must still reduce ratings.
  // Allocate the final total over the remaining nominal portions in that case.
  if (!(nominalBlock + nominalWard > 0)) return spellDefenseSplit(card, total);
  const [block, ward] = allocateInteger(total, [nominalBlock, nominalWard]);
  return { block, ward };
}

/**
 * computeMeterGuardGain(ctx, entity, base, card) → the Poise or Ward guard a
 * gainPoise / gainWard effect grants: its base plus the same rating bonus the
 * card's Block reads (cardRatingBonus 'block' — DR on a physical skill, PR on
 * a magical card), floored, min 0. No Dexterity, Frail or block modifiers: a
 * guard is not Block. Pure; the preview reads it too.
 */
function computeMeterGuardGain(ctx, entity, base, card = null) {
  const ratingAdd = CombatRatingsEnabled(ctx) ? Ratings.cardRatingBonus(ctx, entity, card, 'block', base) : 0;
  const amt = Math.floor(base + ratingAdd);
  return amt < 0 ? 0 : amt;
}

/**
 * gainMeterGuard — adds to entity.poiseGuard or entity.wardGuard. The guard
 * absorbs physical (Poise) or magical (Ward) impact before the matching meter
 * fills (combatRatings.js absorbMeterGuard) and clears at the start of its
 * owner's turn, with Block.
 */
function gainMeterGuard(ctx, entity, meter, base, card = null) {
  if (!entity.alive) return 0;
  if (usesSingleBreakMeter(ctx) && meter === 'ward') meter = 'poise';
  const amt = computeMeterGuardGain(ctx, entity, base, card);
  const key = meter + 'Guard';
  if (amt > 0) entity[key] = (entity[key] || 0) + amt;
  ctx.emit('meterGuardGained', {
    targetId: entity.id, meter, amount: amt, total: entity[key] || 0,
    // The weight-priced Dodge Roll's guard is the dodge visual's cue
    // (model/combatEffectEvents.js); any other gainPoise card is not a dodge.
    ...(card?.cardId && ctx.registries.cards.has(card.cardId) && ctx.registries.cards.get(card.cardId).weightClassPriced ? { dodge: true } : {}),
    ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(entity) } : {}),
  });
  return amt;
}

// Both protection opcodes share the spell-defense allocation. Rating and
// status modifiers were computed on the total; neither portion reapplies them.
function gainSpellDefenseAmount(ctx, entity, split, card) {
  const block = split.block > 0 ? gainBlockAmount(ctx, entity, split.block, card, false) : 0;
  const ward = split.ward > 0 ? refillWardShare(ctx, entity, split.ward, card) : 0;
  return block + ward;
}

// A Block win's stacks go to the card's player once per play, and only when Block was gained.
function ApplyBlockMatchupStacks(ctx, action, gained)
{
  // Every effect of one expanded play shares its group, so the guard lives there.
  const play = action.meta?.expansionGroup || action;
  if (!(gained > 0) || play.matchupStacksApplied)
  {
    return;
  }
  const effect = TriangleBlockEffect(ctx, action.source, action.card);
  if (ApplyMatchupStacks(ctx, action.source, effect?.stacks) > 0)
  {
    play.matchupStacksApplied = true;
  }
}

/** gainBlock — mutating block gain with 'blockCap' modifier honored. */
function gainBlock(ctx, entity, base, card = null) {
  if (configuredCombat(ctx) && !fixCoreEnabled(ctx)) {
    const amount = computeBlockGain(ctx, entity, base, card);
    entity.block = (entity.block || 0) + amount;
    ctx.emit('blockGained', { targetId: entity.id, amount, total: entity.block });
    return amount;
  }
  if (!entity.alive) return 0;
  if (fixCoreEnabled(ctx) && !card?.syntheticDefense && (card?.cardId || card?.moveId)) return gainBlockAmount(ctx, entity, computeBlockGain(ctx, entity, base, card), card);
  if (ctx.combatExpansionVersion === 2) {
    const split = computeSpellDefenseGain(ctx, entity, base, card);
    if (split) return gainSpellDefenseAmount(ctx, entity, split, card);
  }
  if (ctx.combatExpansionVersion === 2 && card?.combatProfile) {
    const share = contactMagicShare(ctx, { ...card.combatProfile, ...(Number.isFinite(card.magicShare) ? { magicShare: card.magicShare } : {}) });
    // A whole magic guard is Barrier (refilling Ward first). A split guard gives its magic share that way and the rest as Block.
    if (share >= 1) return gainBarrier(ctx, entity, base, card);
    if (share > 0) {
      const amount = computeBlockGain(ctx, entity, base, card);
      const magic = Math.floor(amount * share + 1e-9);
      if (magic > 0) refillWardShare(ctx, entity, magic, card);
      if (amount - magic > 0) gainBlockAmount(ctx, entity, amount - magic, card, false);
      return amount;
    }
  }
  return gainBlockAmount(ctx, entity, computeBlockGain(ctx, entity, base, card), card, isMagicalAttack(ctx, card));
}

// The Block a guard lays down. A magical guard's Block is also Ward-provenance (wardBlock) unless it is a split guard's physical part.
function gainBlockAmount(ctx, entity, amount, card = null, wardProvenance = false) {
  let amt = amount;
  const cap = statuses.getCap(ctx, entity, 'blockCap');
  if (cap != null && entity.block + amt > cap) {
    amt = Math.max(0, cap - entity.block);
  }
  reconcileWardBlock(entity);
  entity.block += amt;
  if (fixCoreEnabled(ctx) && amt > 0 && !card?.syntheticDefense && (card?.cardId || card?.moveId)) {
    syncWardMaximum(ctx, entity); syncPoiseMaximum(ctx, entity);
    if (!fixCoreWardDisabled(ctx)) Control.restorePersistentWard(ctx, entity, amt, { source: 'block-card', overflow: false, modifierPercent: 0 });
    Control.restorePersistentPoise(ctx, entity, amt, { source: 'block-card', overflow: false });
  }
  if (amt > 0 && card && wardProvenance) entity.wardBlock = (entity.wardBlock || 0) + amt;
  // Block laid by an Earth card is not bypassed by a built-in Pierce (owner, 2026-11-18); it is read as min(earthBlock, block).
  const earth = fixCoreEnabled(ctx) ? fixCorePierceRules(fixCoreRules(ctx, entity)).earthSource : null;
  if (amt > 0 && earth && (card?.tags || card?.authoredTags || []).includes(`school:${earth}`)) entity.earthBlock = Math.min((entity.earthBlock || 0) + amt, entity.block);
  ctx.emit('blockGained', {
    targetId: entity.id, amount: amt,
    // A guard no card raised names what did (a Defend stance's turn-start protection), for the log.
    ...(card?.logSource ? { source: card.logSource } : {}),
    ...wardBlockReceipt(entity),
    ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(entity) } : {}),
    // The card that raised it, when one did (engine/skillXp.js pays its piece's
    // group), and in co-op the seat that played it — a guard cast on an ally
    // is the caster's shield work, not the ally's.
    ...(card && card.instanceId ? { cardInstanceId: card.instanceId, sourceHand: card.sourceHand, grantedBy: card.grantedBy,
      ...(Object.hasOwn(card, 'usedArmamentId') ? { usedArmamentId: card.usedArmamentId } : {}),
      ...(ctx.playerIdForEntity && ctx.playerKey ? { sourcePlayerId: ctx.playerKey } : {}) } : {}),
  });
  return amt;
}

function runGuardStackOpcode(ctx, action, eff) {
  if (eff.op === 'gainCounterStacks') {
    if (!fixCoreEnabled(ctx)) return true; // Core 2 only (SPEC §17)
    // A Counter card adds the Block it stands behind, after its own Block grant.
    // Owner 2026-11-15: under the card-stack rule the grant is the card's own 1..3 (CounterStackGrant), never the Block held.
    const grant = eff.amount === undefined ? CounterStackGrant(ctx, action.card) : 0;
    for (const t of resolveTargets(ctx, action, eff.target)) { const gained = eff.amount !== undefined ? evalNum(ctx, action, eff.amount, 0, t) : grant || t.block; gainCounterStacks(ctx, t, gained > 0 && !eff.noGainBonus ? gained + GearGainBonus(t, 'counter') : gained); }
    return true;
  }
  if (eff.op === 'applyReflect') {
    if (!fixCoreEnabled(ctx)) return true;
    for (const t of resolveTargets(ctx, action, eff.target)) gainReflectStacks(ctx, t, evalNum(ctx, action, eff.amount, 1, t));
    return true;
  }
  return false;
}

function gainPoiseOrWard(ctx, action, eff) {
      if (configuredCombat(ctx)) {
        if (eff.op === 'gainPoise' && configuredModule(ctx, 'defenses')?.include?.includes('poise')) {
          for (const t of resolveTargets(ctx, action, eff.target)) {
            t.gameProfilePoise = (t.gameProfilePoise || 0) + Math.max(0, evalNum(ctx, action, eff.amount, 0, t));
            ctx.emit('meterGuardGained', { targetId: t.id, meter: 'poise', amount: t.gameProfilePoise, total: t.gameProfilePoise });
          }
        }
        return;
      }
      const meter = eff.op === 'gainPoise' ? 'poise' : 'ward';
      for (const t of resolveTargets(ctx, action, eff.target)) {
        // The same amount the preview shows: the base plus the card's rating bonus (computeMeterGuardGain).
        if (ctx.combatExpansionVersion === 2 && meter === 'ward') restoreExpandedWard(ctx, t, computeMeterGuardGain(ctx, t, evalNum(ctx, action, eff.amount, 0, t), action.card), { onceKey: eff.oncePerCombat });
        else gainMeterGuard(ctx, t, meter, evalNum(ctx, action, eff.amount, 0, t), action.card);
      }
      return;
}

export const GainBarrier = gainBarrier;
export const GainBarrierAmount = gainBarrierAmount;
export const RestoreExpandedWard = restoreExpandedWard;
export const ContactMagicShare = contactMagicShare;
export const ComputeBlockGain = computeBlockGain;
export const ComputeSpellDefenseGain = computeSpellDefenseGain;
export const ComputeMeterGuardGain = computeMeterGuardGain;
export const GainMeterGuard = gainMeterGuard;
export { ApplyBlockMatchupStacks };
export const GainBlock = gainBlock;
export const GainBlockAmount = gainBlockAmount;
export const RunGuardStackOpcode = runGuardStackOpcode;
export const GainPoiseOrWard = gainPoiseOrWard;
