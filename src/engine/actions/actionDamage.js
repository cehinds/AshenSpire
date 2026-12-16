// src/engine/actions/actionDamage.js — the damage op: attack sums, crits, wards, thorns.

import { resolveAttackHit } from '../stanceHit.js';
import { stanceEffectiveness } from '../../model/stanceRules.js';
import { ForceRules } from '../../model/elementIdentityRules.js';
import {
    fixCoreEnabled,
    protectionReceipt,
    fixCoreWardDisabled,
    damageReceipt,
    FixCoreStackPoolPoints,
    FixCoreStackPoolStacks,
    WARD_STATUS_ID,
    fixCorePierceRules,
    ReceiptPoiseLoss,
} from '../../model/fixCoreMechanics.js';
import { fixCoreRules } from '../../model/fixCoreRulesCache.js';
import {
    proposalHitPlan,
    proposalAfterHit,
    proposalTargetPlan,
    applyProposalPlan,
} from '../proposalStatusRuntime.js';
import {
    configuredCombat,
    configuredModule,
    profileDamageReceipt,
} from '../gameProfileCombat.js';
import { CounterReturnAmount } from '../stanceBenefits.js';
import { ApplyMatchupStacks } from '../matchupStacks.js';
import { ApplyElementReceipt } from '../elementIdentity.js';
import { spendReflectStacks, reflectReturned } from '../guardStacks.js';
import {
    counterBlockBonus,
    counterReturnSpent,
    paidCounterContact,
} from '../counterRule.js';
import { rollD20Check } from '../d20Chance.js';
import { CombatRatingsEnabled } from '../../model/simpleCombatFlags.js';
import { CombatScalingValue } from '../../model/derivedStats.js';
import { COMBAT_SCALING_CHANNEL, EntityScalingInputs } from '../../model/combatScaling.js';
import {
    ApplyEntityModifiers,
    EffectiveEntityAttributes,
    MODIFIER_TARGET,
} from '../../model/entityModifiers.js';
import { allocateInteger, taggedBonusFloor } from '../../model/combatRules.js';
import * as statuses from '../../framework/statusSemantics.js';
import * as Triggers from '../triggers.js';
import { usesSingleBreakMeter } from '../../model/breakMeter.js';
import { passiveMult } from '../../model/registries.js';
import * as Properties from '../properties.js';
import * as Ratings from '../combatRatings.js';
import {
    isMagicalAttack,
    ratingDamageMultiplier,
    schoolResistanceMultiplier,
    canonicalDamageType,
    magicDamageTypeOf,
    splitDamageTypesOf,
    splitContactParts,
    componentPartsOf,
    isForceHit,
    schoolOf,
} from '../../model/combatRatings.js';
import { reconcileWardBlock, wardBlockReceipt } from '../../model/blockPresentation.js';
import * as Matchups from '../combatMatchups.js';
import { typedDefenseAmount } from '../combatExpansionEquipment.js';
import { creditKnowledgeImpact } from '../enemyKnowledge.js';
import * as Control from '../combatStatusControl.js';
import { silencedStacks, combatProfileFor } from '../../model/combatCardProfile.js';
import { syncWardMaximum, syncPoiseMaximum } from '../combatPools.js';
import {
  EvalModifierAmount,
  LivingEnemies as livingEnemies,
  ResolveTargets as resolveTargets,
} from './actionTargets.js';
import {
    SeatOf as seatOf,
    ApplyLoseHp as applyLoseHp,
    ApplyHeal as applyHeal,
    AfterHpChange as afterHpChange,
} from './actionHp.js';
import {
    ClaimStagger as claimStagger,
    FixCorePoiseBreak as fixCorePoiseBreak,
    ApplyWeaknessEffects as applyWeaknessEffects,
    BreakPoise as breakPoise,
    StaggerEnemy as staggerEnemy,
    DealPoiseDamage as dealPoiseDamage,
} from './actionStagger.js';
import { ContactMagicShare as contactMagicShare } from './actionDefenses.js';


const WARD_DEPLETED_REASON = 'depleted';

// ---------------------------------------------------------------------------
// Shared math (also used by combat.js previews — no duplicated math in the UI)
// ---------------------------------------------------------------------------

/**
 * Silenced and its kin: `spellDamageDealtMult` scales only a spell-camp
 * carrier's damage for its owner (authored profile camp; an unprofiled carrier
 * falls back to the magical-attack reading). Physical damage is untouched.
 * Legacy combat only: in expanded combat (v2) Silenced shrinks no damage; it
 * raises spell costs and wards off Force instead (owner, 2026-10-13).
 */
function spellDamageDealtMultiplier(ctx, source, carrier) {
  if (!source || ctx.combatExpansionVersion === 2) return 1;
  // Read the modifier first: with none active the hit's camp never matters.
  const mult = statuses.getMult(ctx, source, 'spellDamageDealtMult');
  if (mult === 1) return 1;
  const profile = Matchups.combatProfileOf(carrier);
  const spell = profile ? ['spell', 'spells', 'magic', 'magical'].includes(profile.camp) : !!carrier && isMagicalAttack(ctx, carrier);
  return spell ? mult : 1;
}

/**
 * computeAttackDamage(ctx, source, target|null, base) → final integer damage.
 * Pure (no mutation). Pass target = null to preview without defender mods.
 */
function computeAttackDamage(ctx, source, target, base, attackTags, carrier = null, { matchups = true, beforeDefense = false, proposal = true } = {}) {
  if (configuredCombat(ctx)) {
    const receipt = profileDamageReceipt(ctx, source, target, base, carrier, { proposal });
    // Group preparation needs the positive incoming contact before stance and
    // protection math. Live application supplies that defense receipt once.
    return beforeDefense ? receipt.raw : receipt.amount;
  }
  const cardTags = [...(carrier?.authoredTags || []), ...(carrier?.tags || [])];
  const offenseCheck = (pred) => Triggers.evalPredicate(ctx, pred, { owner: source, target, ...(carrier?.cardId || cardTags.length ? { card: carrier } : {}), event: { cardTags } });
  const scalingInputs = EntityScalingInputs(ctx, source);
  const effectiveAttrs = EffectiveEntityAttributes(ctx, source, scalingInputs.attributes, offenseCheck);
  const scalingDmg = carrier?.skipRatingBonus ? 0 : CombatScalingValue(ctx, COMBAT_SCALING_CHANNEL.damage, effectiveAttrs, scalingInputs.level);
  const ratingDmg = !CombatRatingsEnabled(ctx) || carrier?.skipRatingBonus ? 0 : Ratings.cardRatingBonus(ctx, source, carrier, 'damage', base);
  const ratedBase = carrier?.skipRatingBonus
    ? base
    : ApplyEntityModifiers(
      ctx,
      source,
      MODIFIER_TARGET.outgoingDamage,
      base + ratingDmg + scalingDmg,
      offenseCheck,
      (amount) => EvalModifierAmount(ctx, amount, { owner: source, target, card: carrier, cardTags }),
    );
  let dmg = ratedBase * stanceEffectiveness(ctx, source, carrier);
  const school = carrier && carrier.damageSchool;
  if (source && source.kind === 'player' && school) {
    dmg += source.damageBySchoolAdd && Number.isFinite(source.damageBySchoolAdd[school])
      ? source.damageBySchoolAdd[school]
      : 0;
  }
  dmg += statuses.getAdd(ctx, source, 'attackDamageAdd');
  dmg *= statuses.getMult(ctx, source, 'damageDealtMult') * spellDamageDealtMultiplier(ctx, source, carrier);
  if (target) dmg *= statuses.getMult(ctx, target, 'damageTakenMult');
  if (target && dmg > 0) {
    const defCheck = (pred) => Triggers.evalPredicate(ctx, pred, { owner: target, source, ...(carrier?.cardId || cardTags.length ? { card: carrier } : {}), event: { cardTags } });
    dmg = Math.max(0, ApplyEntityModifiers(ctx, target, MODIFIER_TARGET.incomingDamage, dmg, defCheck));
  }
  // Pools only in expanded combat (owner decision, 2026-10-12): no Poise or Ward rating cut. Legacy keeps it.
  if (target && !beforeDefense && ctx.combatExpansionVersion !== 2) dmg *= ratingDamageMultiplier(ctx, target, isMagicalAttack(ctx, carrier));
  // Tag-scoped extra vulnerability (#61): statuses whose taggedVulnerability
  // tags intersect the hit's effect tags. Composition is the row's DECLARED
  // stacking rule (closed enum, validated): 'multiplicative' sources multiply
  // in like every shipped *Mult (flat per status, stack-count-invariant);
  // 'additive' sources pool (mult − 1) and apply once. Both lanes are
  // stack-invariant, so the ceiling is the closed-form product of DISTINCT
  // table mults — stacks can never raise it.
  // THE BONUS ROUNDS UP (owner, 2026-10-12, #12): the tagged factor is kept
  // apart and its bonus is ceil'd on the otherwise-final damage below, so a
  // base-3 card still gains a point. Every other multiplier keeps its floor.
  let tagged = 1;
  if (target && attackTags && attackTags.length) {
    let addPool = 0;
    for (const [id, inst] of Object.entries(target.statuses || {})) {
      if (!inst || (inst.meter ? inst.meter.value : inst.stacks) <= 0) continue;
      const def = ctx.registries.statuses.get(id);
      const tv = def && def.taggedVulnerability;
      if (!tv || !tv.tags.some((t) => attackTags.includes(t))) continue;
      if (tv.stacking === 'multiplicative') tagged *= tv.mult;
      else addPool += tv.mult - 1;
    }
    if (addPool > 0) tagged *= 1 + addPool;
  }
  if (target && school) {
    if (!beforeDefense) dmg *= schoolResistanceMultiplier(ctx, target, school);
    for (const [id, inst] of Object.entries(target.statuses || {})) {
      if (!inst || (inst.meter ? inst.meter.value : inst.stacks) <= 0) continue;
      const def = ctx.registries.statuses.get(id);
      if (def && def.schoolDamageVulnerability && def.schoolDamageVulnerability.school === school) {
        dmg *= 1 + (inst.stacks || 0) / 100;
      }
    }
  }
  dmg = taggedBonusFloor(dmg, tagged);
  if(proposal && target) dmg=proposalHitPlan(ctx,source,target,dmg,carrier || {}).amount;
  dmg = dmg < 0 ? 0 : dmg;
  return matchups ? Matchups.prepareMatchupHit(ctx, source, target, carrier, dmg).amount : dmg;
}

/**
 * One derivation for live actions and previews: card identity comes from CSV.
 *
 * THERE IS NO MODULE-GLOBAL FALLBACK HERE, AND THAT IS THE POINT. Five review
 * rounds found the same defect at five addresses: a reader that preferred the
 * ACTIVE content but fell back to the shipped fold in content/tags.js whenever
 * the active answer looked uninteresting — absent, then empty, then falsy. Each
 * fix narrowed the condition and the next round found the next condition. The
 * condition was never the bug; having two sources was. So the global is gone
 * from this path: what answers is the active content, in the order the run
 * itself layers it —
 *
 *   1. the card INSTANCE (`cardTags`), which model/registries.js writes only
 *      onto an equipment-generated card. Absent means an ordinary card and is
 *      the one genuine miss; `[]` grants no inherited identity. An explicitly
 *      tagged local effect may still describe its own hit.
 *   2. the card ROW in the supplied registries, stamped from that bundle's own
 *      tagging rows.
 *   3. the EFFECT, which came out of that same bundle, and is what speaks for a
 *      non-card effect (no cardId at all) and for isolated engine fixtures whose
 *      cards carry no rows.
 *
 * A caller with no registries and no effect tags gets `[]` — the honest answer,
 * because nothing it handed us said otherwise. It no longer gets the shipped
 * game's tags for a bundle it never supplied.
 */
function attackTagsFor(action, effect, registries) {
  if (action.card && Array.isArray(action.card.tags)) {
    return action.card.tags.length || !Array.isArray(effect.tags) ? action.card.tags : effect.tags;
  }
  const cardId = action.card && action.card.cardId;
  if (cardId && registries && registries.cards && registries.cards.has(cardId)) {
    const stamped = registries.cards.get(cardId).tags;
    if (Array.isArray(stamped) && stamped.length) return stamped;
  }
  return Array.isArray(effect.tags) ? effect.tags : [];
}

// Co-op seats for a crit receipt, so a client can place its callout over a
// player target (whose entity id is the shared 'player'). Solo adds nothing.
function critSeats(ctx, source, target) {
  return ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source), targetPlayerId: ctx.playerIdForEntity(target) } : {};
}

/**
 * critChance(rules, attributes, tags) → { chance, multiplier } for an attack of
 * these tags (SPEC §13.4o): every matching rule adds base + Σ weight ×
 * attribute / divisor, the sum is capped at the highest matching cap, and the
 * multiplier is the highest matching one. No match is { chance: 0 }.
 */
function critChance(rules, attributes, tags) {
  const tagSet = new Set(Array.isArray(tags) ? tags : []);
  const matching = (Array.isArray(rules) ? rules : []).filter((rule) => rule && (rule.tags || []).some((tag) => tagSet.has(tag)));
  if (!matching.length) return { chance: 0, multiplier: 1 };
  const sum = matching.reduce((total, rule) => total + (rule.base || 0) + Object.entries(rule.weights || {})
    .reduce((n, [id, w]) => n + w * (Number(attributes && attributes[id]) || 0), 0) / (rule.divisor || 100), 0);
  const cap = Math.max(...matching.map((rule) => (Number.isFinite(rule.cap) ? rule.cap : 1)));
  return { chance: Math.max(0, Math.min(cap, sum)), multiplier: Math.max(...matching.map((rule) => rule.multiplier || 1)) };
}

// The roll: only the player's attacks, only with a crit rule that matches, on
// the combatProcs stream (nothing is drawn without a rule, so a run with no
// such feat draws exactly what it always drew).
// The roll is logged as critRolled (owner, 2026-11-01): a d20, `chance` the percentage, `target` the number to meet or beat
// (crit on d20 >= 21 - round(chance% / 5)); `roll`/`rolls` are the dice.
// `info` ({ targetId, cardId }) only labels the event; it never changes the draw.
function rollCrit(ctx, source, tags, info = {}) {
  if (!source || source.kind !== 'player' || !Array.isArray(source.critRules) || !source.critRules.length) return 0;
  const { chance, multiplier } = critChance(source.critRules, ctx.attributes, tags);
  if (!(chance > 0) || !(multiplier > 1)) return 0;
  const check = rollD20Check(ctx.rng, 'combatProcs', chance * 100);
  const { success } = check;
  ctx.emit?.('critRolled', { sourceId: source.id, targetId: info.targetId, cardId: info.cardId,
    // Seats like critHit: all player entities share 'player', so a co-op log names the roller by seat.
    ...(info.target ? critSeats(ctx, source, info.target) : ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source) } : {}),
    die: 'd20', roll: check.roll, rolls: check.rolls, target: check.target, chance: Math.round(chance * 1e4) / 100, multiplier, success });
  return success ? multiplier : 0;
}

/**
 * applyAttackDamage(ctx, source, target, base) — full attack resolution:
 * §4.2 math, block absorption first, then HP. Emits damageDealt (+ hpLost if
 * HP was touched), handles deaths and phase checks. Returns final damage.
 */
function applyAttackDamage(ctx, source, target, base, attackTags, carrier = null) {
  if(!target?.alive)return 0;
  const resolved=carrier || {};
  if(resolved.expansionContact?.receipt?.avoided || resolved.expansionContact?.receipt?.contactHits?.[resolved.expansionContact.index]===false)return 0;
  const decisionKey=ctx.playerIdForEntity?.(target) || target.id,decisions=resolved.proposalTargetDecisions;
  const cached=decisions?.[decisionKey],targetPlan=cached || proposalTargetPlan(ctx,source,target,resolved,{resolve:true});
  if(!cached) {if(decisions)decisions[decisionKey]=targetPlan;applyProposalPlan(ctx,{statusChanges:targetPlan.statusChanges},source,target,resolved);}
  if(!targetPlan.allowed || targetPlan.avoided) {ctx.emit('proposalHitAvoided',{sourceId:source?.id,targetId:target.id,perception:!targetPlan.allowed});return 0;}
  const raw=configuredCombat(ctx) ? profileDamageReceipt(ctx,source,target,base,resolved,{proposal:false}).raw : computeAttackDamage(ctx,source,target,base,attackTags,resolved,{matchups:false,beforeDefense:true,proposal:false});
  const plan=proposalHitPlan(ctx,source,target,raw,resolved);
  const hp=target.hp,eventStart=ctx.eventLog?.length || 0;
  const amount=plan.healing>0 ? 0 : applyBaseAttackDamage(ctx,source,target,base,attackTags,resolved);
  if(plan.healing>0) applyHeal(ctx,target,plan.healing);
  const contact=(ctx.eventLog || []).slice(eventStart).find(event=>event.type==='damageDealt' && event.targetId===target.id);
  if(plan.healing>0 || raw>0 && contact && !contact.evaded && !contact.immune){applyProposalPlan(ctx,plan,source,target,resolved);proposalAfterHit(ctx,source,target,raw,Math.max(0,hp-target.hp),resolved);}
  return amount;
}
function applyBaseAttackDamage(ctx, source, target, base, attackTags, carrier = null) {
  if (!target || !target.alive) return 0;
  if (configuredCombat(ctx)) return applyProfileDamage(ctx, source, target, base, carrier);
  if (ctx.combatExpansionVersion === 2) return applyExpandedDamage(ctx, source, target, base, attackTags, carrier);
  const targetStatusesBefore = structuredClone(target.statuses || {});
  const computed = computeAttackDamage(ctx, source, target, base, attackTags, carrier, { matchups: false });
  // A critical hit multiplies the finished blow, before Block takes its share.
  const critical = carrier && carrier.critMultiplier > 1 ? Math.floor(computed * carrier.critMultiplier) : computed;
  if (critical > computed) ctx.emit('critHit', { sourceId: source?.id, targetId: target.id, ...critSeats(ctx, source, target), multiplier: carrier.critMultiplier, amount: critical });
  const tactical = Matchups.prepareMatchupHit(ctx, source, target, carrier, critical);
  const dmg = tactical.amount;
  const blockBefore = target.block;
  const blocked = Math.min(target.block, Math.max(0, dmg - tactical.guardBypass));
  target.block -= blocked;
  reconcileWardBlock(target);
  const hpLoss = dmg - blocked;
  const hpBefore = target.hp;
  if (hpLoss > 0) target.hp -= hpLoss;
  creditKnowledgeImpact(ctx, target, dmg, tactical.smash && dmg > critical);
  ctx.emit('damageDealt', {
    ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source), targetPlayerId: ctx.playerIdForEntity(target) } : {}),
    sourceId: source ? source.id : null,
    targetId: target.id,
    amount: dmg,
    blocked,
    hpRemoved: Math.max(0, Math.min(hpLoss, hpBefore)), // the HP the hit actually took: a killing blow is not charged for its overkill
    // The card that landed it, for the readers that pay by the piece that lent
    // it (engine/skillXp.js): which hand, which piece. Absent when no card did.
    ...(carrier && carrier.instanceId ? { cardInstanceId: carrier.instanceId, sourceHand: carrier.sourceHand, grantedBy: carrier.grantedBy } : {}),
    blockRemaining: target.block,
    ...wardBlockReceipt(target),
    isAttack: true,
  });
  // Block going from above zero to zero by this hit is a break. A Smash that does it also reports
  // GUARD BREAK (combatGuardBroken); this blockBroken is marked smash, and fx.js shows GUARD BREAK alone.
  if (blockBefore > 0 && !(target.block > 0)) ctx.emit('blockBroken', { targetId: target.id, sourceId: source?.id, ...seatOf(ctx, target),
    ...(Matchups.isSmashGuardBreak(tactical, target) ? { smash: true } : {}) });
  if (hpLoss > 0) {
    ctx.emit('hpLost', { ...seatOf(ctx, target), targetId: target.id, amount: hpLoss, cause: 'attack' });
    if (!usesSingleBreakMeter(ctx) && !carrier?.combatReaction) applyArcaneExposure(ctx, source, target, carrier);
  }
  afterHpChange(ctx, target, { targetStatusesBefore, sourceId: source?.id, ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source) } : {}) });
  Matchups.completeMatchupHit(ctx, source, target, carrier, tactical, { blocked, hpLoss,
    applySmashBreakPoise: amount => dealPoiseDamage(ctx, target, amount, { knowledgeMatchup: true, carrier, source }) });
  for (const effect of Matchups.matchupRiderEffects(ctx, source, target, carrier, { amount: dmg, hpLoss })) {
    ctx.enqueue({ effect, source, owner: source, target, card: { ...carrier, combatReaction: true }, meta: { combatDamageRider: true } });
  }
  return dmg;
}

function attachOptionalFields(targetObject, fieldEntries)
{
  for (const [shouldInclude, key, value] of fieldEntries)
  {
    if (shouldInclude)
    {
      targetObject[key] = value;
    }
  }

  return targetObject;
}

// The key order is part of the event log a seeded fight is pinned by, so it follows the original emit.
function damageCardFields(carrier)
{
  const hasCardInstance = Boolean(carrier.instanceId);
  const hasUsedArmament = hasCardInstance && Object.hasOwn(carrier, 'usedArmamentId');

  return [
    [hasCardInstance, 'cardInstanceId', carrier.instanceId],
    [hasCardInstance, 'sourceHand', carrier.sourceHand],
    [hasCardInstance, 'grantedBy', carrier.grantedBy],
    [hasUsedArmament, 'usedArmamentId', carrier.usedArmamentId],
  ];
}

function damageProtectionFields(target, receipt)
{
  return [
    [Boolean(target.broken), 'targetBroken', true],
    [Boolean(receipt.wardHpAbsorbed), 'wardAbsorbed', receipt.wardHpAbsorbed],
    [Boolean(receipt.wardHpAbsorbed), 'wardHpBuffer', true],
    [Boolean(receipt.wardHpAbsorbed), 'wardHpRemaining', target.wardHp || 0],
    [Boolean(receipt.pierceBypassed), 'pierced', receipt.pierceBypassed],
    [Boolean(receipt.pierceBypassed), 'piercePoise', receipt.piercePoise],
    [Boolean(receipt.magicPoise), 'magicPoise', receipt.magicPoise],
    [Boolean(receipt.poiseDrain), 'poiseDamage', receipt.poiseDrain],
    [Boolean(receipt.broken?.block), 'blockBroken', receipt.broken?.block],
    [Boolean(receipt.broken?.poise), 'poiseBroken', receipt.broken?.poise],
  ];
}

function buildDamageDealtEvent(source, target, receipt, carrier, hpBefore)
{
  const damageEvent = {
    sourceId: source?.id || null,
    targetId: target.id,
  };

  attachOptionalFields(damageEvent, damageCardFields(carrier));
  Object.assign(damageEvent, {
    amount: receipt.amount,
    blocked: receipt.blocked,
    hpLoss: receipt.hpLoss,
    hpRemoved: Math.max(0, Math.min(receipt.hpLoss, hpBefore)),
    poiseMitigated: receipt.poiseMitigated,
    poiseAbsorbed: receipt.poiseMitigated,
  });
  attachOptionalFields(damageEvent, damageProtectionFields(target, receipt));
  Object.assign(damageEvent, {
    wardMitigated: receipt.wardMitigated,
    damageReceipt: receipt.damageReceipt,
    evaded: receipt.evaded,
    advantage: receipt.advantage,
  });
  attachOptionalFields(damageEvent, [
    [Boolean(receipt.weaknesses?.length), 'weaknesses', receipt.weaknesses],
  ]);

  return Object.assign(damageEvent, {
    blockRemaining: target.block,
    wardRemaining: target.persistentWard?.value,
    poiseRemaining: target.persistentPoise?.value,
    isAttack: true,
  });
}

function attachFlatBreakToCarrier(carrier, effect, hitIndex)
{
  if (hitIndex !== 0)
  {
    return;
  }

  const flatBlockBreak = effect.breakBlock ?? effect.blockBreak;
  if (flatBlockBreak > 0)
  {
    carrier.breakBlock = flatBlockBreak;
  }

  if (effect.breakPoise > 0)
  {
    carrier.breakPoise = effect.breakPoise;
  }
}

// Emptied Ward HP takes the Ward status with it.
function removeDepletedWard(ctx, target)
{
  delete target.wardHp;
  if (!target.statuses?.[WARD_STATUS_ID])
  {
    return;
  }
  statuses.removeStatus(
    ctx,
    target,
    WARD_STATUS_ID,
    {
      reason: WARD_DEPLETED_REASON,
    },
  );
}

// The Ward HP a hit took leaves the pool, and the Ward stacks follow the points left.
function spendWardHp(
  ctx,
  target,
  absorbed,
)
{
  const wardBefore = FixCoreStackPoolPoints(
    ctx,
    target,
    WARD_STATUS_ID,
  );
  const wardAfter = Math.max(0, wardBefore - absorbed);
  const spent = {
    wardBefore,
    wardAfter,
  };
  if (wardAfter <= 0)
  {
    removeDepletedWard(ctx, target);
    return spent;
  }
  target.wardHp = wardAfter;
  const wardStacks = FixCoreStackPoolStacks(
    ctx,
    WARD_STATUS_ID,
    wardAfter,
  );
  const heldWard = target.statuses?.[WARD_STATUS_ID];
  if (wardStacks > 0 && heldWard)
  {
    heldWard.stacks = wardStacks;
  }
  return spent;
}

// One receipt evaluator drives configured live damage and detached previews.
function applyProfileDamage(ctx, source, target, base, carrier) {
  // A reflected hit is sent back, not thrown: it needs no hit roll (SPEC §17, Reflect).
  if (fixCoreEnabled(ctx) && !carrier?.expansionContact && !carrier?.reflectedHit && resolveAttackHit(ctx, source, target, carrier)?.hit === false) return 0;
  if (carrier?.onLandedContact?.() === false) return 0; // lightning: Bedrock and the Shocked contest only on a landed hit (SPEC 4.7)
  // The Block the target holds as this hit arrives, kept per hit on the action's receipt for the Poise riders that follow (the preview's
  // previewBlockAtHit), whatever the contact policy: one receipt can carry every hit of a whole-action play.
  if (carrier?.expansionContact?.receipt) carrier.expansionContact.receipt.blockBefore = Math.max(0, target.block || 0);
  const chance = profileDamageReceipt(ctx, source, target, base, carrier);
  // A Counter with advantage over this hit adds Block before the hit is absorbed (SPEC §17).
  // Automatic returns share the owner-cycle limit. A newly paid per-contact
  // response carries its exact preparation serial and earns its own Block.
  const counterBlock = fixCoreEnabled(ctx) && carrier?.expansionContact
    && (!counterReturnSpent(target) || paidCounterContact(ctx, carrier, carrier.expansionContact.receipt?.counter))
    ? counterBlockBonus(ctx, carrier.expansionContact.receipt, carrier.expansionContact.index, chance.damageReceipt?.hits?.[0]?.incoming) : 0;
  if (counterBlock > 0) {
    // The same blockCap (Unbreakable) clamp gainBlock applies.
    const gained = Matchups.CounterBlockGrant(ctx, target, counterBlock);
    target.block = (target.block || 0) + gained;
    if (gained > 0) ctx.emit('blockGained', { targetId: target.id, amount: gained, total: target.block, source: 'counter', ...seatOf(ctx, target) });
  }
  const receipt = profileDamageReceipt(ctx, source, target, base, carrier,
    { roll: !fixCoreEnabled(ctx) && chance.hitChance < 1 ? ctx.rng.float(configuredModule(ctx, 'stances')?.accuracyStream || 'combatAvoidance') : null });
  const tactical = carrier?.expansionContact?.receipt;
  if (tactical) {
    // Replace the planned estimate with the executed receipt. No second defense
    // pass or legacy avoidance roll may change the configured contact.
    const index = carrier.expansionContact.index;
    tactical.amount += receipt.amount - (tactical.amounts[index] || 0);
    tactical.amounts[index] = receipt.amount;
    // The Counter return reads the damage before Block and Poise took anything (SPEC §17).
    (tactical.incomings ||= [])[index] = receipt.damageReceipt?.hits?.[0]?.incoming ?? receipt.amount;
    Matchups.recordTacticalContact(tactical, { hpLoss: receipt.hpLoss, blocked: receipt.blocked });
    if (receipt.evaded) tactical.avoided = true;
  }
  const before = target.block || 0;
  let poiseBefore = 0;
  let wardBefore = 0, wardAfter = 0;
  target.block = receipt.blockRemaining;
  if (target.earthBlock) target.earthBlock = Math.min(target.earthBlock, target.block);
  if (fixCoreEnabled(ctx)) {
    if (receipt.wardHpAbsorbed > 0) {
      ({ wardBefore, wardAfter } = spendWardHp(
        ctx,
        target,
        receipt.wardHpAbsorbed,
      ));
    }
    if (!receipt.wardHpBuffer && target.persistentWard) target.persistentWard.value = Math.max(0, target.persistentWard.value - receipt.wardMitigated);
    if (target.persistentPoise) {
      poiseBefore = target.persistentPoise.value;
      target.persistentPoise.value = Math.max(0, target.persistentPoise.value - ReceiptPoiseLoss(receipt));
    }
  }
  const hpBefore = target.hp;
  target.hp -= receipt.hpLoss;
  // Stone Skin spent against the Pierce this hit carried (the quote spends nothing; the landed hit does).
  const skinStatus = receipt.skinSpent > 0 ? fixCorePierceRules(fixCoreRules(ctx, target)).skinStatus : null;
  if (skinStatus) statuses.removeStatus(ctx, target, skinStatus, { amount: receipt.skinSpent, reason: 'consumed' });
  const damageEvent = buildDamageDealtEvent(source, target, receipt, carrier, hpBefore);
  ctx.emit('damageDealt', damageEvent);
  if (wardBefore > 0 && wardAfter === 0) ctx.emit('wardBroken', { targetId: target.id, targetKind: target.kind, sourceId: source?.id, ...seatOf(ctx, target) });
  if (before > 0 && target.block === 0) ctx.emit('blockBroken', { sourceId: source?.id, targetId: target.id });
  if (receipt.hpLoss > 0) ctx.emit('hpLost', { targetId: target.id, amount: receipt.hpLoss, cause: 'attack' });
  ApplyElementReceipt(ctx, source, target, receipt, carrier); // element identity (W25): what a landed hit of its element does
  if (!receipt.evaded) Matchups.BreakStanceOnHit(ctx, source, target, carrier, { blockBefore: before, incoming: receipt.raw });
  // Poise taken from above zero to zero is a break: the owner takes the Staggered stance (D13).
  const poiseBroke = fixCoreEnabled(ctx) && poiseBefore > 0 && target.persistentPoise?.value === 0 && target.alive && target.hp > 0;
  if (poiseBroke) fixCorePoiseBreak(ctx, source, target, carrier);
  // One break is one stagger: a hit that already broke Poise has staggered the target.
  if (receipt.interrupted && !poiseBroke && target.kind === 'enemy' && target.alive) {
    if (claimStagger(ctx, target)) staggerEnemy(ctx, target);
  }
  applyWeaknessEffects(ctx, source, target, receipt);
  afterHpChange(ctx, target, { sourceId: source?.id });
  ThornsReturn(ctx, source, target, carrier, receipt);
  if (receipt.reflect) reflectBack(ctx, source, target, carrier, receipt.reflect);
  if (receipt.hpLoss > 0 && fixCoreEnabled(ctx)) stanceCounterBack(ctx, source, target, carrier, receipt);
  if (!receipt.evaded) ApplyMatchupStacks(ctx, source, receipt.matchupStacks);
  delete ctx.elementHit;
  return receipt.amount;
}

/**
 * Thorns (owner, 2026-11-18): an attacker that lands a hit on a holder takes damage equal to the holder's Thorns stacks (a status row's `thorns.perStack` per stack).
 * Constant, no decay. A row with `onBlockOnly` (Fire Thorns, the Lantern) answers only a hit that met Block. The return is plain HP loss, never an attack, so it
 * cannot trigger Thorns, Reflect or a Counter; a reflected, countered or reactive hit is not an attacker landing a hit.
 */
function ThornsDamage(ctx, source, target, carrier, receipt) {
  if (!source?.alive || !target || source === target || source.kind === target.kind || receipt?.evaded || carrier?.reflectedHit || carrier?.counterReturnAttack || carrier?.proposalReactive) return 0;
  let total = 0;
  for (const [id, inst] of Object.entries(target.statuses || {})) {
    const row = inst?.stacks > 0 ? ctx.registries?.statuses?.get(id)?.thorns : null;
    if (!row || (row.onBlockOnly && !(receipt.blocked > 0))) continue;
    let amount = row.perStack * inst.stacks;
    if (row.element) {
      const resist = Math.max(0, source.damageResistPercent?.[row.element] || 0);
      amount = Math.max(0, Math.ceil(amount * (1 - resist / 100))); // a floor of 0 damage, no ceiling on resistance
    }
    total += amount;
  }
  return total;
}
function ThornsReturn(ctx, source, target, carrier, receipt) {
  const total = ThornsDamage(ctx, source, target, carrier, receipt);
  if (total > 0) {
    ctx.emit('thornsReturned', { sourceId: target.id, targetId: source.id, amount: total });
    applyLoseHp(ctx, source, total, 'thorns', { sourceId: target.id });
  }
  return total;
}

// Owner, 2026-11-14 (Wave 2.5): a unit in Counter stance returned 25% of the HP a hit cost it; the shipped data dropped that return on 2026-11-15 (batch 5), so only a fight saved with `hpReturnFraction` still runs it.
// It travels as the same flagged return hit Reflect sends, so it needs no hit roll and can neither reflect, counter nor return again.
function stanceCounterBack(ctx, source, target, carrier, receipt) {
  const amount = CounterReturnAmount(ctx, receipt.defenseStance, receipt.hpLoss, carrier);
  if (!(amount > 0) || !source?.alive || source === target || source.kind === target.kind) return;
  ctx.emit('stanceCounterReturn', { sourceId: target.id, targetId: source.id, amount, original: receipt.hpLoss, ...seatOf(ctx, target) });
  const profile = { ...carrier?.combatProfile, maneuver: 'counter', counterReturnAttack: true };
  applyProfileDamage(ctx, target, source, amount, { combatReaction: true, reflectedHit: true, counterReturnAttack: true, skipRatingBonus: true, proposalReactive: true,
    damageSchool: carrier?.damageSchool, combatProfile: profile, tags: carrier?.tags, combatRiderTargets: [],
    ...(Number.isFinite(carrier?.magicShare) ? { magicShare: carrier.magicShare } : {}), ...(carrier?.physicalDamageType ? { physicalDamageType: carrier.physicalDamageType } : {}) });
}

// The side a Sweep's splash can reach: the primary target's own side (every living enemy, or every living player seat).
function splashSide(ctx, primary) {
  if (primary?.kind === 'enemy') return livingEnemies(ctx);
  return ctx.players ? [...ctx.players.values()].map(row => row.entity) : [ctx.player].filter(Boolean);
}

// Reflect (owner 2026-10-31, SPEC §17): the landed hit sends floor(original incoming x min(cap, stacks x returnPerStack)) back as the
// same damage type and costs the reflector one stack. The return is flagged so it can neither reflect nor counter again.
function reflectBack(ctx, source, target, carrier, reflect) {
  // The holder's own survival is irrelevant: a landed eligible hit always spends the stack and sends its share back (SPEC §17).
  if (!source?.alive || source === target) return;
  const amount = reflectReturned(reflect.original, reflect.stacks);
  const left = (spendReflectStacks(ctx, target, 1), target.reflectStacks || 0);
  ctx.emit('reflectTriggered', { sourceId: target.id, targetId: source.id, amount, stacks: reflect.stacks, stacksLeft: left, original: reflect.original,
    ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(target) } : {}) });
  if (amount <= 0) return;
  const profile = { ...carrier?.combatProfile, maneuver: 'counter', counterReturnAttack: true };
  applyProfileDamage(ctx, target, source, amount, { combatReaction: true, reflectedHit: true, counterReturnAttack: true, skipRatingBonus: true, proposalReactive: true,
    damageSchool: carrier?.damageSchool, combatProfile: profile, tags: carrier?.tags, combatRiderTargets: [],
    // The incoming hit's damage-routing overrides ride along so the return keeps its physical/magical split (SPEC §17).
    ...(Number.isFinite(carrier?.magicShare) ? { magicShare: carrier.magicShare } : {}),
    ...(carrier?.physicalDamageType ? { physicalDamageType: carrier.physicalDamageType } : {}),
    ...(carrier?.attack ? { attack: carrier.attack } : {}) });
}

// The part a contact's rating bonus lands in: a spell's Power ('pr') is magic, a weapon's Attack ('ar') physical.
// Another rating, or none, is untyped and joins the card's primary part.
function ratingBonusPart(ctx, carrier) {
  if (carrier?.ratingId === 'pr') return 'magic';
  if (carrier?.ratingId === 'ar') return 'physical';
  if (carrier?.ratingId) return null;
  return isMagicalAttack(ctx, carrier) ? 'magic' : 'physical';
}

// The damage a carrier's rating adds on top of its card damage: the same figure computeAttackDamage adds to the base.
function cardRatingDamage(ctx, source, carrier, base) {
  if (carrier?.skipRatingBonus) return 0;
  return Math.max(0, Math.floor(Ratings.cardRatingBonus(ctx, source, carrier, 'damage', base) || 0));
}

/**
 * silencedForceContacts(ctx, target, profiles) → per contact, whether it is a Force HIT the
 * target's Silenced stacks make it immune to (expanded combat, owner 2026-10-13). Decided once,
 * up front, for the whole action: each Force hit, in order, claims one stack and is negated
 * whole; once the stacks run out, later hits land. A non-damage contact claims none: every
 * Force effect spends its stack when it resolves (spendSilencedForEffect), and that spend never
 * un-immunes a hit already decided.
 */
function silencedForceContacts(ctx, target, profiles) {
  let left = ctx.combatExpansionVersion === 2 ? silencedStacks(target) : 0;
  return profiles.map(profile => {
    if (profile?.effect || !(left > 0) || !isForceHit(profile)) return false;
    left -= 1;
    return true;
  });
}

// Ops that, written without a target, act on their owner (hand, piles, Stamina, stance).
const OWNER_OPS = new Set(['draw', 'discard', 'exhaust', 'addCard', 'gainEnergy', 'retain', 'grantCardCharge',
  'shuffleDiscardIntoDraw', 'enterStance', 'grantRollMode']);

// Any effect of a Force card other than its damage hits spends one Silenced stack of each
// creature it resolves onto, per application (owner, 2026-10-13): a status, push, Ward strip,
// draw (its owner) or any other op. A random target is not re-rolled here, so a randomEnemy
// effect spends nothing.
function spendSilencedForEffect(ctx, action, eff) {
  if (ctx.combatExpansionVersion !== 2 || !action.card || action.meta?.stanceEntry || action.meta?.stanceRestore
    || ['damage', 'completeCombatAction'].includes(eff.op) || eff.target === 'randomEnemy') return;
  if (!isForceHit(action.card.combatProfile || combatProfileFor(action.card))) return;
  const targets = eff.target === undefined && OWNER_OPS.has(eff.op) ? [action.owner || action.source].filter(Boolean) : resolveTargets(ctx, action, eff.target);
  for (const target of targets) {
    if (action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(target) || target.id]?.receipt?.avoided) continue;
    spendSilencedStack(ctx, target);
  }
}

/** Spend one Silenced stack for a Force contact; the log shows it as consumed. */
function spendSilencedStack(ctx, target) {
  if (silencedStacks(target) > 0) statuses.removeStatus(ctx, target, 'silenced', { amount: 1, reason: 'consumed' });
}

function prepareExpandedDefense(ctx, target, receipt, carrier) {
  if (configuredCombat(ctx)) return;
  if (receipt.defendedAmounts) return;
  // Force hits that meet a Silenced target's stacks: their Force (Arcane) part is negated before any defence.
  receipt.silencedImmune = silencedForceContacts(ctx, target, receipt.profiles);
  const hits = receipt.amounts.map((amount, index) => {
    const profile = receipt.profiles[index];
    const share = contactMagicShare(ctx, profile);
    const split = share > 0 && share < 1;
    // The split is the card's own damage (profile.splitBase, defaulting to the whole hit for a caller without one). Combat-time bonuses join after it.
    const primary = share >= 1 ? 'magic' : share <= 0 ? 'physical' : profile.camp === 'spell' ? 'magic' : 'physical';
    const parts = splitContactParts({ amount, base: profile.splitBase ?? amount, ratingBonus: profile.ratingBonus || 0,
      ratingPart: profile.ratingPart ?? null, share, primary });
    const legacy = canonicalDamageType(profile.damageType) || 'blunt';
    // A weapon's authored physical type types the physical part whether or not the hit splits.
    const physical = profile.physicalDamageType || legacy;
    const types = split ? splitDamageTypesOf(profile) : { magic: magicDamageTypeOf(profile) || legacy, physical };
    // A hit that lists its damage components keeps them: each part spreads over its own component types by weight.
    const components = componentPartsOf(profile);
    return { amount, split, magic: parts.magic, physical: parts.physical, types,
      typeWeights: { magic: components?.magic.length ? components.magic : [{ type: types.magic, weight: 1 }],
        physical: components?.physical.length ? components.physical : [{ type: types.physical, weight: 1 }] } };
  });
  // Typed defence, once per (camp, type) group of parts.
  const parts = [];
  const pushTyped = (index, magic, amount, weights) => {
    if (!(amount > 0)) return;
    const live = weights.filter(row => row.weight > 0);
    const rows = live.length ? live : [{ type: weights[0].type, weight: 1 }];
    allocateInteger(amount, rows.map(row => row.weight)).forEach((share, i) => {
      if (share > 0) parts.push({ index, magic, camp: magic ? 'spell' : 'physical', type: rows[i].type, amount: share });
    });
  };
  hits.forEach((hit, index) => {
    pushTyped(index, true, hit.magic, hit.typeWeights.magic);
    pushTyped(index, false, hit.physical, hit.typeWeights.physical);
  });
  // A Silenced creature is immune to Force (owner, 2026-10-13): only a Force hit's Arcane parts are
  // negated; its other parts (Blunt and the rest) go on through Block, Poise and HP. A hit that is all
  // Arcane is negated whole.
  // A Force-school hit with no component list is Force whole (owner, 2026-11-18: Force is physical, so its parts are Blunt, not Arcane): every part is negated.
  const wholeForce = receipt.profiles.map(profile => ForceRules(ctx).magicShare === 0 && schoolOf(profile) === 'force' && !componentPartsOf(profile));
  receipt.forceImmuneAmounts = hits.map(() => 0);
  for (let p = parts.length - 1; p >= 0; p--) {
    if (!receipt.silencedImmune[parts[p].index] || (parts[p].type !== 'arcane' && !wholeForce[parts[p].index])) continue;
    receipt.forceImmuneAmounts[parts[p].index] += parts[p].amount;
    parts.splice(p, 1);
  }
  receipt.forceImmuneWhole = hits.map((hit, index) => receipt.silencedImmune[index] && !parts.some(part => part.index === index));
  const groups = new Map();
  parts.forEach((part, p) => {
    const key = `${part.camp}:${part.type}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  });
  const typed = parts.map(() => 0);
  for (const [key, members] of groups) {
    const [camp, type] = key.split(':');
    const total = members.reduce((sum, p) => sum + parts[p].amount, 0);
    let amount;
    // Pools only: no Poise or Ward rating cut. Only school resistance shapes a typed part before Block and Poise.
    amount = Math.max(0, Math.floor(total * schoolResistanceMultiplier(ctx, target, carrier?.damageSchool)));
    amount = typedDefenseAmount(target, type, amount);
    const shares = total > 0 ? allocateInteger(amount, members.map(p => parts[p].amount)) : members.map(() => 0);
    members.forEach((p, i) => { typed[p] = shares[i]; });
  }
  const magicTyped = hits.map(() => 0), physicalTyped = hits.map(() => 0);
  parts.forEach((part, p) => {
    if (part.magic) magicTyped[part.index] += typed[p]; else physicalTyped[part.index] += typed[p];
  });
  // Block soaks the whole hit, the physical part first and then the magic part, in the order contacts strike (owner, 2026-10-25).
  // A pierce bypass (piercing damage or a Precision tag) lets that much of the hit past Block. What Block leaves of the magic meets Barrier, then Ward.
  const blockable = physicalTyped.slice();
  const residual = hits.map(() => 0);
  const magicBlocked = hits.map(() => 0);
  const magicToWard = magicTyped.slice();
  const physicalBypassed = hits.map(() => 0), bypassSpent = hits.map(() => 0);
  let blockLeft = Math.max(0, target.block || 0);
  let bypassLeft = receipt.guardBypass || 0;
  hits.forEach((hit, index) => {
    const pool = physicalTyped[index];
    const bypass = Math.min(pool + magicTyped[index], bypassLeft);
    bypassLeft -= bypass;
    const physicalBypass = Math.min(pool, bypass);
    physicalBypassed[index] = physicalBypass; bypassSpent[index] = bypass;
    const blocked = Math.min(blockLeft, Math.max(0, pool - physicalBypass));
    blockLeft -= blocked;
    residual[index] = pool - blocked;
    magicBlocked[index] = Math.min(blockLeft, Math.max(0, magicTyped[index] - (bypass - physicalBypass)));
    blockLeft -= magicBlocked[index];
    magicToWard[index] = magicTyped[index] - magicBlocked[index];
  });
  const magicHits = hits.map((hit, index) => index).filter(index => hits[index].magic > 0);
  // Magic meets Barrier, then Ward, once per action. Barrier is consumed in hit order and soaks
  // fully. Ward's budget is shared over the magic parts and spent by what it absorbs.
  syncWardMaximum(ctx, target);
  const barrierSpent = hits.map(() => 0);
  const afterBarrier = magicHits.map(index => magicToWard[index]);
  let wardBudget = Math.max(0, target.persistentWard?.value || 0);
  const legacyWardTotal = afterBarrier.reduce((sum, value) => sum + value, 0);
  const legacyWard = legacyWardTotal > 0 ? allocateInteger(Math.min(wardBudget, legacyWardTotal), afterBarrier) : afterBarrier.map(() => 0);
  const magicLeft = hits.map(() => 0), wardSpent = hits.map(() => 0), wardReduced = hits.map(() => 0);
  const protectionSources = hits.map(() => []);
  magicHits.forEach((index, j) => {
    const after = afterBarrier[j];
    if (fixCoreEnabled(ctx)) {
      const shadow = { ...target, persistentWard: { ...target.persistentWard, value: wardBudget } };
      const protection = protectionReceipt(ctx, shadow, 'magical', after);
      magicLeft[index] = protection.amount;
      wardReduced[index] = protection.reduced;
      wardSpent[index] = Math.min(wardBudget, protection.reduced);
      protectionSources[index].push(...protection.sources);
    } else {
      const share = legacyWard[j];
      magicLeft[index] = !hits[index].split && after > 0 && share > 0 ? Math.max(1, after - share) : after - share;
      wardSpent[index] = wardReduced[index] = after - magicLeft[index];
    }
    wardBudget -= wardSpent[index];
  });
  // A split hit that would cost no HP while Ward absorbed some of it lets 1 through from Ward.
  hits.forEach((hit, index) => {
    if (!fixCoreEnabled(ctx) && residual[index] === 0 && magicLeft[index] === 0 && wardSpent[index] > 0) {
      magicLeft[index] += 1;
      wardSpent[index] -= 1;
    }
  });
  // Poise soaks what Block left of a physical part, in the same order. Each physical part it
  // meets still lets at least 1 through. With Ward on, a magic part never meets Poise. With Ward
  // switched off (fixCoreWardDisabled) the magic Barrier left meets Poise like a physical residual,
  // so Poise cuts all damage; Block still never soaks magic.
  const poiseMeetsMagic = fixCoreEnabled(ctx) && fixCoreWardDisabled(ctx);
  syncPoiseMaximum(ctx, target);
  let poiseLeft = Math.max(0, target.persistentPoise?.value || 0);
  const poiseAbsorbed = hits.map(() => 0);
  hits.forEach((hit, index) => {
    const poiseIn = residual[index] + (poiseMeetsMagic ? magicLeft[index] : 0);
    if (poiseIn > 0 && poiseLeft > 0) {
      if (fixCoreEnabled(ctx)) {
        const shadow = { ...target, persistentPoise: { ...target.persistentPoise, value: poiseLeft } };
        const protection = protectionReceipt(ctx, shadow, 'physical', poiseIn);
        poiseAbsorbed[index] = protection.reduced;
        protectionSources[index].push(...protection.sources);
      } else poiseAbsorbed[index] = residual[index] - Math.max(1, residual[index] - poiseLeft);
      poiseLeft = Math.max(0, poiseLeft - poiseAbsorbed[index]);
    }
  });
  // What each contact costs HP once Block and Poise have done their part: the figure a preview shows.
  receipt.hpAmounts = hits.map((hit, index) => residual[index] - poiseAbsorbed[index] + magicLeft[index]);
  receipt.defendedAmounts = hits.map((hit, index) => physicalTyped[index] + magicLeft[index]);
  receipt.barrierSpentAmounts = barrierSpent;
  receipt.wardSpentAmounts = wardSpent;
  receipt.wardReducedAmounts = wardReduced;
  receipt.poiseReducedAmounts = poiseAbsorbed;
  receipt.damageReceipt = damageReceipt(target.id, hits.map((hit, index) => ({
    incoming: hit.amount, physical: physicalTyped[index], magical: magicTyped[index],
    blocked: physicalTyped[index] - residual[index] + magicBlocked[index], wardReduced: wardReduced[index],
    poiseReduced: poiseAbsorbed[index], hpLoss: receipt.hpAmounts[index],
    sources: [{ id: 'incoming', label: 'Offensive damage', amount: hit.amount, stage: 'offense', operation: 'set' },
      ...protectionSources[index],
      { id: 'block', label: 'Block', amount: residual[index] - physicalTyped[index], stage: 'mitigation', operation: 'add' }]
  })));
  // resistedAmounts is the whole protection a hit met; magicResistedAmounts is what Barrier and Ward kept of the magic part alone.
  receipt.resistedAmounts = receipt.amounts.map((amount, index) => Math.max(0, amount - receipt.defendedAmounts[index]));
  receipt.magicResistedAmounts = hits.map((hit, index) => Math.max(0, magicToWard[index] - magicLeft[index]));
  receipt.magicBlockedAmounts = magicBlocked;
  receipt.magicAmounts = magicTyped;
  receipt.physicalAmounts = physicalTyped;
  receipt.blockableAmounts = blockable;
  receipt.guardBypassRemaining = receipt.guardBypass || 0;
  // The live apply spends the bypass exactly as planned: per contact, its physical share and its whole share.
  receipt.physicalBypassAmounts = physicalBypassed;
  receipt.guardBypassAmounts = bypassSpent;
}

function applyExpandedDamage(ctx, source, target, base, tags, carrier = {}) {
  const planned = carrier.expansionContact;
  const profile = { ...carrier.combatProfile, range: carrier.combatProfile?.range || 'melee', targeting: carrier.combatProfile?.targeting || 'single' };
  const raw = planned ? planned.receipt.amounts[planned.index] : Math.floor(computeAttackDamage(ctx, source, target, base, tags, carrier, { matchups: false, beforeDefense: true }) * (carrier.critMultiplier || 1));
  const split = { splitBase: Math.max(0, Math.floor(base)), ratingBonus: cardRatingDamage(ctx, source, carrier, base), ratingPart: ratingBonusPart(ctx, carrier) };
  const tactical = planned?.receipt || Matchups.beginTacticalAction(ctx, source, target, carrier, [{ ...profile, ...split, amount: raw }],
    { ...Control.statusIncomingModifier(ctx, target, profile), restrictions: Control.controlRestrictions(ctx, target) });
  if (tactical.avoided || tactical.contactHits?.[planned?.index || 0] === false) return 0;
  if (carrier.critMultiplier > 1) ctx.emit('critHit', { sourceId: source?.id, targetId: target.id, ...critSeats(ctx, source, target), multiplier: carrier.critMultiplier, amount: raw });
  prepareExpandedDefense(ctx, target, tactical, carrier);
  const contactIndex = planned?.index || 0;
  if (tactical.forceImmuneWhole?.[contactIndex]) {
    // A Silenced creature is immune to Force: a hit that is all Force is negated whole, then it spends one stack.
    const type = ctx.combatExpansionRules.matchups.damageAliases[profile.damageType] || profile.damageType;
    Matchups.recordTacticalContact(tactical, { hpLoss: 0, blocked: 0, wardResisted: 0 });
    ctx.emit('damageDealt', { sourceId: source?.id, targetId: target.id, amount: 0, blocked: 0, wardResisted: 0, resisted: raw,
      immune: true, silencedImmune: true, damageType: type, blockRemaining: target.block || 0,
      ...(tactical.forceImmuneAmounts?.[contactIndex] ? { forceImmune: tactical.forceImmuneAmounts[contactIndex] } : {}),
      magicAmount: 0, physicalAmount: 0, ...seatOf(ctx, target), ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source) } : {}),
      ...(carrier.instanceId ? { cardInstanceId: carrier.instanceId, sourceHand: carrier.sourceHand, grantedBy: carrier.grantedBy } : {}), isAttack: true });
    spendSilencedStack(ctx, target);
    return 0;
  }
  let amount = tactical.defendedAmounts[contactIndex] || 0;
  const spell = profile.camp === 'spell';
  // Matchup and control vulnerabilities precede typed defenses and Ward.
  const type = ctx.combatExpansionRules.matchups.damageAliases[profile.damageType] || profile.damageType;
  // The whole protection a hit met (Block, Poise, Barrier, Ward) decides whether a counter returns; the Ward figure reports only the magic part.
  const resisted = tactical.resistedAmounts[contactIndex] || 0;
  const ward = tactical.magicResistedAmounts?.[contactIndex] || 0;
  // The plan was made for the whole action. A status rider may have spent Barrier or
  // Ward between hits: what the live pool no longer holds is not absorbed for free,
  // so it goes back into this hit before Block.
  const plannedWard = tactical.wardSpentAmounts?.[contactIndex] || 0;
  // Break events are collected here and emitted after damageDealt, so the log reads the hit first.
  const breaks = [];
  let wardSpent = 0;
  if (plannedWard > 0 && target.persistentWard?.value > 0) {
    const spend = Control.spendPersistentWard(ctx, target, plannedWard, { cause: 'damage', sourceId: source?.id, deferBreak: true });
    wardSpent = spend.spent;
    if (spend.breakEvent) breaks.push(['wardBroken', spend.breakEvent]);
  }
  const plannedReduction = fixCoreEnabled(ctx) ? tactical.wardReducedAmounts?.[contactIndex] ?? plannedWard : plannedWard;
  // Revalidate the current active pool: status riders between contacts can change it.
  const liveWardReduction = fixCoreEnabled(ctx) ? (plannedWard > 0 && wardSpent > 0 ? plannedReduction : 0) : wardSpent;
  amount += plannedReduction - liveWardReduction;
  // Block soaks the physical part first, then the magic part the plan assigned it (owner, 2026-10-25); a pierce bypass spends none of it.
  const pool = 'block';
  const blockable = tactical.blockableAmounts?.[contactIndex] ?? (spell ? 0 : amount);
  // The plan spent the bypass over the whole hit, physical then magic, in contact order; the live apply follows it, so
  // a bypass the plan gave to one contact's magic is not carried to the next contact's physical part.
  const plannedBypass = tactical.physicalBypassAmounts?.[contactIndex];
  const bypass = plannedBypass === undefined ? Math.min(blockable, tactical.guardBypassRemaining || 0) : Math.min(blockable, plannedBypass);
  tactical.guardBypassRemaining -= plannedBypass === undefined ? bypass
    : Math.min(tactical.guardBypassRemaining || 0, tactical.guardBypassAmounts?.[contactIndex] ?? bypass);
  const blockBefore = target[pool] || 0;
  const blocked = Math.min(Math.max(0, target[pool] || 0), Math.max(0, blockable - bypass));
  target[pool] = Math.max(0, (target[pool] || 0) - blocked);
  // The planned magic Block comes off what the live pool still holds; any shortfall (a rider spent Block between hits) lands as damage.
  const plannedMagicBlock = tactical.magicBlockedAmounts?.[contactIndex] || 0;
  const magicBlocked = Math.min(Math.max(0, target[pool] || 0), plannedMagicBlock);
  target[pool] = Math.max(0, (target[pool] || 0) - magicBlocked);
  amount += plannedMagicBlock - magicBlocked;
  if (blockBefore > 0 && !(target[pool] > 0)) breaks.push(['blockBroken', { targetId: target.id, sourceId: source?.id, ...seatOf(ctx, target),
    ...(Matchups.isSmashGuardBreak(tactical, target) ? { smash: true } : {}) }]);
  // Poise is the physical twin of Ward and sits after Block: it soaks what Block left of the
  // physical part, and each physical hit it meets still lets at least 1 through. A magic part never meets it,
  // unless Ward is switched off: then the magic Barrier left joins the physical residual (as in prepareExpandedDefense).
  let hpLoss = amount - blocked;
  const poiseMeetsMagic = fixCoreEnabled(ctx) && fixCoreWardDisabled(ctx);
  const physicalLeft = Math.max(0, blockable - blocked) + (poiseMeetsMagic ? Math.max(0, amount - blockable) : 0);
  let poiseAbsorbed = 0;
  let poiseBroke = false;
  if (physicalLeft > 0 && target.persistentPoise) {
    syncPoiseMaximum(ctx, target);
    const poise = target.persistentPoise;
    if (poise.value > 0) {
      const passing = fixCoreEnabled(ctx) ? protectionReceipt(ctx, target, 'physical', physicalLeft).amount : Math.max(1, physicalLeft - poise.value);
      poiseAbsorbed = physicalLeft - passing;
      poise.value = Math.max(0, poise.value - poiseAbsorbed);
      hpLoss -= poiseAbsorbed;
      if (poise.value === 0) { poiseBroke = true; breaks.push(breakPoise(ctx, source, target)); }
    }
  }
  const hpBefore = target.hp;
  if (hpLoss) target.hp -= hpLoss;
  // A nested group may have spent protection after the parent receipt was priced.
  if (ctx._previewTree && !ctx.planningCopy)
  {
      tactical.hpAmounts[contactIndex] = hpLoss;
      const hit = tactical.damageReceipt?.hits?.[contactIndex];
      if (hit)
      {
          Object.assign(hit, {
              blocked: blocked + magicBlocked,
              wardReduced: liveWardReduction,
              poiseReduced: poiseAbsorbed,
              hpLoss,
          });
      }
  }
  // From here `amount` is what the hit did after Poise, as it is after Ward; the log adds each layer back.
  amount -= poiseAbsorbed;
  creditKnowledgeImpact(ctx, target, amount, tactical.knowledgeBonus > 0);
  Matchups.recordTacticalContact(tactical, { hpLoss, blocked: blocked + magicBlocked, wardResisted: resisted });
  // `amount` already excludes the magic Block soaked, so the event adds it back: amount - blocked is the HP actually lost.
  ctx.emit('damageDealt', { sourceId: source?.id, targetId: target.id, amount: amount + magicBlocked, blocked: blocked + magicBlocked, wardResisted: ward, hpRemoved: Math.max(0, Math.min(hpLoss, hpBefore)),
    ...(fixCoreEnabled(ctx) ? { damageReceipt: damageReceipt(target.id, [{ ...tactical.damageReceipt?.hits?.[contactIndex],
      incoming: raw, physical: blockable, magical: tactical.magicAmounts?.[contactIndex] || 0,
      blocked: blocked + magicBlocked, wardReduced: liveWardReduction, poiseReduced: poiseAbsorbed, hpLoss,
      sources: tactical.damageReceipt?.hits?.[contactIndex]?.sources || [] }]) } : {}),
    // The hit as it arrived, before typed resistance or weakness: the log's starting figure.
    ...(Number.isFinite(tactical.amounts?.[contactIndex]) ? { incoming: tactical.amounts[contactIndex] } : {}),
    // The blow before any status, matchup or critical modifier: the printed amount plus its rating bonus.
    ...(Number.isFinite(split.splitBase) ? { base: split.splitBase + (Number(split.ratingBonus) || 0) } : {}),
    // The whole protection before Block (typed reduction, immunity, Barrier, Ward), when it differs from the Ward figure.
    ...(resisted !== ward ? { resisted } : {}),
    ...(wardSpent ? { wardAbsorbed: wardSpent, wardRemaining: target.persistentWard?.value || 0 } : {}),
    ...(poiseAbsorbed ? { poiseAbsorbed, poiseRemaining: target.persistentPoise?.value || 0 } : {}),
    // The Force (Arcane) part a Silenced target was immune to; the rest of the hit landed.
    ...(tactical.forceImmuneAmounts?.[contactIndex] ? { forceImmune: tactical.forceImmuneAmounts[contactIndex] } : {}),
    damageType: type, blockRemaining: target.block || 0,
    // The hit's typed parts before Barrier and Ward: magicAmount + physicalAmount is the hit.
    magicAmount: tactical.magicAmounts?.[contactIndex] || 0, physicalAmount: tactical.physicalAmounts?.[contactIndex] || 0,
    ...seatOf(ctx, target), ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source) } : {}),
    ...(carrier.instanceId ? { cardInstanceId: carrier.instanceId, sourceHand: carrier.sourceHand, grantedBy: carrier.grantedBy } : {}), isAttack: true });
  // A hit with a Force part spends one Silenced stack once it has landed.
  if (tactical.silencedImmune?.[contactIndex]) spendSilencedStack(ctx, target);
  // A Ward or Poise break interrupts an enemy: its prepared action is cancelled. emitBreak settles
  // whether it really did (a killing hit or a refused stagger does not) before the break is logged.
  for (const [type, payload] of breaks) {
    if (type === 'wardBroken' || type === 'poiseBroken') Control.emitBreak(ctx, target, type, payload, type === 'poiseBroken' ? 'poiseBreak' : 'wardBreak');
    else ctx.emit(type, payload);
  }
  if (hpLoss) ctx.emit('hpLost', { targetId: target.id, amount: hpLoss, cause: 'attack', ...seatOf(ctx, target) });
  // Owner 2026-11-13: Sweep breaks Counter, Smash breaks Defend; the Smash's damage is the hit before matchup and defense (after any stagger this hit caused, so a stagger is not double-handled).
  Matchups.BreakStanceOnHit(ctx, source, target, carrier, { blockBefore, incoming: tactical.rawAmounts?.[contactIndex] ?? raw });
  // Independent pressure resolves even when all direct damage met protection.
  if (!carrier.combatReaction) for (const effect of Matchups.matchupRiderEffects(ctx, source, target, carrier, { amount, hpLoss })) {
    if (['applyStatus', 'buildup'].includes(effect.op)) {
      const authored = effect.amount ?? effect.stacks;
      // Automatic damage-type and technique riders keep their own content budget.
      // Only queued authored applyStatus/buildup effects receive the Spell stance bonus.
      const pressure = Control.applyStatusPressure(ctx, target, effect.status, authored, source, { camp: effect.camp || profile.camp,
        actionKey: carrier.expansionGroup?.key || `${ctx.turn}:${carrier.instanceId || 'reaction'}` });
      Matchups.recordTacticalStatus(tactical, pressure);
    } else if (effect.op === 'poiseDamage') dealPoiseDamage(ctx, target, effect.amount, { cause: `rider:${effect.rider || type}`, carrier, source, blockAtHit: tactical?.blockBefore });
    // Holy's cleanse (target 'self' = the attacker) resolves as on the v1 path;
    // without this a v2 Holy hit cleansed nothing (SPEC §4.7).
    else if (effect.op === 'removeStatus') ctx.enqueue({ effect, source, owner: source, target, card: { ...carrier, combatReaction: true }, meta: { combatDamageRider: true } });
  }
  if (profile.school === 'lightning' && Control.electricalTraits(ctx, target).conductive
    && source?.alive && !Control.electricalTraits(ctx, source).grounded && amount > 0) {
    const backlash = Math.floor(amount / 4);
    if (backlash) applyLoseHp(ctx, source, backlash, 'conductiveBacklash');
  }
  afterHpChange(ctx, target, { sourceId: source?.id });
  return amount;
}

/** Host-only Arcane Exposure mutation, reached only after final HP loss. */
function applyArcaneExposure(ctx, source, target, carrier) {
  if (!target || target.kind !== 'enemy' || !target.arcaneExposure || !carrier) return;
  const schoolMult = ((ctx.registries.balance || {}).arcaneExposure || {}).schoolBuildupMultipliers || {};
  const school = carrier.damageSchool;
  const perHit = carrier.exposureBuildupPerHit;
  const mapped = Number.isFinite(schoolMult[school]) ? schoolMult[school] : 0;
  if (!Number.isInteger(perHit) || perHit <= 0 || mapped <= 0) return;
  // The hit's SOURCE may multiply its buildup: an `exposureBuildupMult` passive
  // on a relic it owns or a property it has mounted (a wand's `overcharge`).
  // Exactly 1 when neither carries one, so every existing hit is unchanged.
  const sourceMult = passiveMult(ctx.registries, (source && source.relicIds) || [], 'exposureBuildupMult', Properties.propertyMountsOf(ctx, source));
  addArcaneExposure(ctx, source, target, { school, attempted: perHit, amountFor: (cfg) => Math.floor(perHit * mapped * cfg.buildupMultiplier * sourceMult) });
}

/**
 * addArcaneExposure(ctx, source, target, { school, attempted, amountFor }) —
 * THE ONE PATH buildup reaches a meter: a hit's (applyArcaneExposure) and a
 * direct pour's (the `arcaneBuildup` opcode, plan phase 8). Immune and locked
 * targets refuse by name; the amount is read off the target's own config once
 * it is known to be configured; a fill resets to zero and breaks.
 */
function addArcaneExposure(ctx, source, target, { school, attempted = null, amountFor }) {
  if (!target || target.kind !== 'enemy' || !target.arcaneExposure) return 0;
  const cfg = target.arcaneExposure;
  if (cfg.mode === 'immune') {
    ctx.emit('arcaneExposureRefused', { targetId: target.id, sourceId: source && source.id, reason: 'immune', school, attempted });
    return 0;
  }
  if (cfg.mode !== 'configured') return 0;
  if (statuses.hasStatus(target, cfg.onBreak.status)) {
    ctx.emit('arcaneExposureRefused', { targetId: target.id, sourceId: source && source.id, reason: 'locked', school, attempted });
    return 0;
  }
  const amount = Math.floor(amountFor(cfg));
  if (amount <= 0) return 0;
  cfg.value += amount;
  ctx.emit('arcaneExposureChanged', { targetId: target.id, sourceId: source && source.id, school, amount, value: cfg.value, threshold: cfg.threshold });
  if (cfg.value < cfg.threshold) return amount;
  cfg.value = 0; // authored resetMode=zero; overflowPolicy=discard
  ctx.emit('arcaneBreak', {
    targetId: target.id, sourceId: source && source.id, school,
    threshold: cfg.threshold, status: cfg.onBreak.status,
    value: cfg.onBreak.value, duration: cfg.onBreak.duration,
  });
  statuses.applyStatus(ctx, target, cfg.onBreak.status, cfg.onBreak.value, source);
  if (target.statuses[cfg.onBreak.status]) target.statuses[cfg.onBreak.status].duration = cfg.onBreak.duration;
  return amount;
}

export const SpellDamageDealtMultiplier = spellDamageDealtMultiplier;
export const ComputeAttackDamage = computeAttackDamage;
export const AttackTagsFor = attackTagsFor;
export const CritChance = critChance;
export const RollCrit = rollCrit;
export const ApplyAttackDamage = applyAttackDamage;
export const AttachFlatBreakToCarrier = attachFlatBreakToCarrier;
export { ThornsDamage };
export { ThornsReturn };
export const SplashSide = splashSide;
export const RatingBonusPart = ratingBonusPart;
export const CardRatingDamage = cardRatingDamage;
export const SilencedForceContacts = silencedForceContacts;
export const SpendSilencedForEffect = spendSilencedForEffect;
export const SpendSilencedStack = spendSilencedStack;
export const PrepareExpandedDefense = prepareExpandedDefense;
export const AddArcaneExposure = addArcaneExposure;
