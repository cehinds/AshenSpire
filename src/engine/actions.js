import { GrantRelicCardCopies } from '../model/cardCopyService.js';
import { CardEntersPlace, CardPlaces } from '../model/cardPlaces.js';
import { effectLifecycleConfig } from '../content/generated/effectLifecycleConfig.js';
import { FINESSE_CHANNEL, PrimaryChannelAttribute } from '../model/attributeCatalog.js';
import * as RangeLineage from './combatRangeLineage.js';
import { recordCollectedCards } from '../model/collectedCards.js';
import * as Engagement from './combatEngagement.js';
import { SwapEnemyRows, PullEnemy } from './bandRows.js';
import { stanceEffectiveness, stanceOf } from '../model/stanceRules.js';
import { fixCoreEnabled, fixCoreWardDisabled } from '../model/fixCoreMechanics.js';
import { MANEUVERS, trimCombatStances } from './concurrentStances.js';
import { proposalThreshold, proposalHealingPlan } from './proposalStatusRuntime.js';
import { addEnemyBurden } from './enemyBurdens.js';
import { moveCards, hasCardChoice } from './cardZones.js';
import { configuredCombat, configuredModule } from './gameProfileCombat.js';
import { SweepSplashTargets, SplashCarrier } from './stanceBenefits.js';
import { FluxMultiplier } from './elementFlux.js';
import { ElementTargets, ElementChain } from './elementIdentity.js';
import { weaknessTickMultiplier } from './weaknesses.js';
import { ChangeAttribute } from './liveStats.js';
import { ModifierDelta, ResolveRetainAction } from '../model/entityModifiers.js';
// src/engine/actions.js — effect-DSL opcode implementations (SPEC §3.4)
//
// A queued ACTION is { effect, source, owner?, target?, card?, meta? }:
//   effect — one opcode object from content data
//   source — the entity performing the effect (player, an enemy, or null in
//            run-level contexts)
//   owner  — the entity owning the trigger/status that produced it (defaults
//            to source); formulas' and targets' 'owner' resolves to this
//   target — the contextual target (e.g. the enemy a card was aimed at)
//   card   — { instanceId, cardId, type } when the action came from a card
//   meta   — { energySpent, ordinalThisTurn, ordinalThisCombat, attackOrdinal }
//
// RULE (SPEC §3.9): nothing mutates HP/block/piles/statuses except an executed
// action. Triggers react to events and only enqueue further actions.
//
// Damage math (SPEC §4.2, order contractual, floor ONCE at the end):
//   dmg = base
//   dmg += attacker per-stack 'attackDamageAdd' modifiers
//   dmg *= attacker 'damageDealtMult' modifiers (and 'spellDamageDealtMult'
//          when the carrier is spell-camp)
//   dmg *= defender 'damageTakenMult' modifiers
//   dmg = floor(dmg); below 0 → 0
// The engine consults the generic status model only — never a named status.
//
// Headless: no document/window/localStorage/timers.

import { COMBAT_OPCODES, RUN_OPCODES, relicInRewardPool } from '../model/schemas.js';
import { AssertVocabHandlers, VOCAB_KINDS, VocabEntries } from '../model/ruleVocab.js';
import { FALLBACK_HAND_MAX } from '../model/statRows.js';
import * as statuses from '../framework/statusSemantics.js';
import * as Triggers from './triggers.js';
import { playerWeightClass } from '../model/combatWeight.js';
import { usesSingleBreakMeter } from '../model/breakMeter.js';
import { canRemoveDeckCard, removeDeckCard } from '../model/cardRemoval.js';
import { acquireFlask, chargeFlaskDefinition } from '../model/gracerefill.js';
import { syncFlaskGrowth } from '../model/flaskgrowth.js';
import { reconcileRunLoadoutHp } from '../model/loadout/cardMods.js';
import { passiveMult } from '../model/registries.js';
import { commitSmithing, smithingPlan } from '../model/smithing.js';
import { cardUpgradeStepsOn, freeCardUpgradeStep, applyFreeCardUpgrade } from '../model/cardUpgradeService.js';
import { coreAffectedCards } from '../model/smithingCore.js';
import { gameProfileServiceActive, withGameProfileService } from '../model/gameProfileRun.js';
import * as Ratings from './combatRatings.js';
import {
    persistentWardMaximum,
    persistentPoiseMaximum,
    magicShareOf,
} from '../model/combatRatings.js';
import { swapRunClass } from '../model/classSwap.js';
import { applyGraceRefill } from './encounters.js';
import { allowAbilityOnce, AttachDeferredCharges, EffectKey, grantAbilityCharge, recordAbilityOffering, requestAbilityDiscard } from './abilityRiders.js';
import * as Matchups from './combatMatchups.js';
import { creditKnowledgeImpact } from './enemyKnowledge.js';

import * as Expanded from './combatExpansionActions.js';
import * as Control from './combatStatusControl.js';
import { isSpellCard } from '../model/combatCardProfile.js';
import { RankUpReady, RaiseCardRank } from '../model/rankUpService.js';
import { syncWardMaximum, syncPoiseMaximum } from './combatPools.js';
export { syncWardMaximum, syncPoiseMaximum };
import * as Blight from './ashenBlight.js';
import { dealElementalHit } from './elementLightning.js';
import {
    ResolveTargets as resolveTargets,
    FormulaCtxFor as formulaCtxFor,
    EvalNum as evalNum,
    EvalRaw as evalRaw,
} from './actions/actionTargets.js';
import {
    SeatOf as seatOf,
    ApplyLoseHp as applyLoseHp,
    ApplyHeal as applyHeal,
} from './actions/actionHp.js';
import {
    DrainFixCorePoise as drainFixCorePoise,
    FixCoreStagger as fixCoreStagger,
    StaggerEnemy as staggerEnemy,
    GrowPoiseMeter as growPoiseMeter,
    BreakEnemy as breakEnemy,
    StaggerPlayer as staggerPlayer,
    LandedPoise as landedPoise,
    DealPoiseDamage as dealPoiseDamage,
    SplitSmashPressure as splitSmashPressure,
    TrackOwnPressure as trackOwnPressure,
} from './actions/actionStagger.js';
import {
    GainBarrier as gainBarrier,
    GainBarrierAmount as gainBarrierAmount,
    RestoreExpandedWard as restoreExpandedWard,
    ContactMagicShare as contactMagicShare,
    ComputeBlockGain as computeBlockGain,
    ComputeSpellDefenseGain as computeSpellDefenseGain,
    ComputeMeterGuardGain as computeMeterGuardGain,
    GainMeterGuard as gainMeterGuard,
    ApplyBlockMatchupStacks,
    GainBlock as gainBlock,
    GainBlockAmount as gainBlockAmount,
    RunGuardStackOpcode as runGuardStackOpcode,
    GainPoiseOrWard as gainPoiseOrWard,
} from './actions/actionDefenses.js';
import { ComposeHandlers, RowGone } from './effectCompose.js';
import {
    DrawCards as drawCards,
    DiscardFromHand as discardFromHand,
    ReturnDiscardInOrder as returnDiscardInOrder,
    ReshuffleDiscardIntoDraw as reshuffleDiscardIntoDraw,
    ModifyOrMoveCards as modifyOrMoveCards,
    InOwnerSeat as inOwnerSeat,
} from './actions/actionCards.js';
import {
    SpellAuthoredStatusBonus as spellAuthoredStatusBonus,
    PlannedStatusTargets as plannedStatusTargets,
    ComputeStatusGrant,
    CounterStacksGranted,
} from './actions/actionStatuses.js';
import {
    SpellDamageDealtMultiplier as spellDamageDealtMultiplier,
    ComputeAttackDamage as computeAttackDamage,
    AttackTagsFor as attackTagsFor,
    CritChance as critChance,
    RollCrit as rollCrit,
    ApplyAttackDamage as applyAttackDamage,
    AttachFlatBreakToCarrier as attachFlatBreakToCarrier,
    ThornsDamage,
    ThornsReturn,
    SplashSide as splashSide,
    RatingBonusPart as ratingBonusPart,
    CardRatingDamage as cardRatingDamage,
    SilencedForceContacts as silencedForceContacts,
    SpendSilencedForEffect as spendSilencedForEffect,
    SpendSilencedStack as spendSilencedStack,
    PrepareExpandedDefense as prepareExpandedDefense,
    AddArcaneExposure as addArcaneExposure,
} from './actions/actionDamage.js';
export { spellDamageDealtMultiplier };
export { computeAttackDamage };
export { attackTagsFor };
export { critChance };
export { rollCrit };
export { applyAttackDamage };
export { ThornsDamage };
export { ThornsReturn };
export { ratingBonusPart };
export { cardRatingDamage };
export { silencedForceContacts };
export { spendSilencedStack };
export { prepareExpandedDefense };
export { addArcaneExposure };
export { ComputeStatusGrant };
export { CounterStacksGranted };
export { drawCards };
export { discardFromHand };
export { returnDiscardInOrder };
export { reshuffleDiscardIntoDraw };
export { gainBarrier };
export { restoreExpandedWard };
export { contactMagicShare };
export { computeBlockGain };
export { computeSpellDefenseGain };
export { computeMeterGuardGain };
export { gainMeterGuard };
export { ApplyBlockMatchupStacks };
export { gainBlock };
export { drainFixCorePoise };
export { fixCoreStagger };
export { staggerEnemy };
export { growPoiseMeter };
export { breakEnemy };
export { staggerPlayer };
export { dealPoiseDamage };
export { applyLoseHp };
export { applyHeal };
export { resolveTargets };
export { formulaCtxFor };

export function executeAction(ctx, action) {
  if (ctx.rangeState && ctx._abilityAction !== action) {
    const previous=ctx._abilityAction;ctx._abilityAction=action;
    try{return executeAction(ctx,action);}finally{if(previous)ctx._abilityAction=previous;else delete ctx._abilityAction;}
  }
  if (ctx.observeRuleNode)
  {
    return ctx.observeRuleNode(action.effect, () => resolveAction(ctx, action));
  }
  return resolveAction(ctx, action);
}

function resolveAction(ctx, action)
{
  if (action.effect?.op === 'completeCombatAction') { Expanded.completeExpandedAction(ctx, action); return; }
  if (ctx.result) return; // combat already decided; remaining actions fizzle
  if (RowGone(ctx, action)) return;
  AttachDeferredCharges(ctx, action);
  const sequence = action.meta?.expansionGroup?.contactSequence;
  if (sequence && action.meta.contactEffectFirst === false && sequence.gates[action.meta.contactEffectIndex] !== true) return;
  if (action.meta?.expansionGroup?.cancelled) return;
  if (ctx.players && action.source?.kind === 'enemy' && action.target?.kind === 'player'
    && !Expanded.expansionTargetPresent(ctx, action.target)) return;
  if (ctx.combatExpansionVersion === 2) Expanded.beginExpandedAction(ctx, action.meta?.expansionGroup, action.source);
  if (action.meta?.combatCounterReaction && (!action.source?.alive || action.meta.combatCounterInterrupted)) return;
  const eff = sequence && action.meta.contactEffectFirst === false
    ? { ...action.effect, if: undefined, oncePerTurn: undefined } : action.effect;

  // Budgeted escape hatch (SPEC §3.1(6)): { script: 'name', ...args }.
  if (typeof eff.script === 'string') {
    if (action.target && action.target.kind !== action.source?.kind
      && action.meta?.expansionGroup?.targets?.[ctx.playerIdForEntity?.(action.target) || action.target.id]?.receipt?.avoided) return;
    const fn = ctx.registries.scripts[eff.script];
    if (typeof fn !== 'function') throw new Error(`Unknown script '${eff.script}'`);
    fn(ctx, action);
    return;
  }

  if (eff.if) {
    const pctx = {
      owner: action.owner || action.source,
      source: action.source,
      target: action.target,
      card: action.card,
      meta: action.meta,
    };
    if (!Triggers.evalPredicate(ctx, eff.if, pctx)) return;
  }
  if (eff.oncePerTurn && !allowAbilityOnce(action.owner || action.source || ctx.player, eff.oncePerTurn, action.card, EffectKey(action, eff))) return;
  if (sequence && action.meta.contactEffectFirst === true) sequence.gates[action.meta.contactEffectIndex] = true;

  const repeat = evalNum(ctx, action, eff.repeat, 1);
  const previous = ctx._abilityAction;
  ctx._abilityAction = action;
  try {
    for (let r = 0; r < repeat; r++) {
      if (action.meta) action.meta.expansionExecutionRepeat = r;
      runOpcode(ctx, action, eff);
      spendSilencedForEffect(ctx, action, eff);
      if (ctx.result || hasCardChoice(ctx)) return;
    }
  } finally { if (previous) ctx._abilityAction = previous; else delete ctx._abilityAction; }
}

export const OPCODE_HANDLERS = Object.freeze({
    ...ComposeHandlers(executeAction),
    grantRollMode: (ctx, action, eff) => {
      if (ctx.combatExpansionVersion !== 2 || eff.roll !== 'evade') throw new Error('Unsupported next-roll mode');
      for (const target of resolveTargets(ctx, action, eff.target)) target.nextEvadeMode = { advantage: !!eff.advantage, disadvantage: !!eff.disadvantage };
      return;
    },
    retain: (ctx, action, eff) => {
      const owner = action.owner || action.source;
      const piles = ctx.players?.get(ctx.playerIdForEntity?.(owner))?.piles || ctx.piles;
      const count = Math.max(0, evalNum(ctx, action, eff.max ?? eff.amount, 0));
      const resolveDef = (card) => (card?.cardId && ctx.registries?.cards?.has?.(card.cardId) ? ctx.registries.cards.get(card.cardId) : card);
      ResolveRetainAction(ctx, owner, piles.hand, eff, count, resolveDef);
      return;
    },
    damage: (ctx, action, eff) => {
      action.meta ||= {};
      // hits may legitimately evaluate to 0 (X-cost at 0 energy whiffs, StS-style).
      const hits = Math.max(0, evalNum(ctx, action, eff.hits, 1));
      const attackTags = attackTagsFor(action, eff, ctx.registries);
      // Every queued effect of a committed card shares its carrier budget.
      // Effect metadata is copied for charges/indices and cannot own that budget.
      const combatRiderTargets = action.card?.combatRiderTargets || action.meta?.combatRiderTargets || [];
      if (action.meta) action.meta.combatRiderTargets = combatRiderTargets;
      for (let h = 0; h < hits; h++) {
        if(ctx.rangeState) action.meta.rangeHitIndex=h;
        // Re-resolve per hit so randomEnemy splits across enemies and per-hit
        // triggers (e.g. stance-applied build-up) see live state.
        const plannedIndex = action.meta?.expansionCursor || 0;
        const plannedContacts = action.meta?.expansionContacts?.[plannedIndex];
        if (plannedContacts) action.meta.expansionCursor = (action.meta.expansionCursor || 0) + 1;
        // Self damage has an accepted target in the seeded plan but does not
        // create a hostile contact/reaction against its own caster. Preserve
        // that target without reviving conditional effects the plan rejected.
        const plannedSelf = plannedContacts ? (action.meta.expansionTargets?.[plannedIndex] || [])
          .map(ref => Expanded.expansionEntity(ctx, ref)).filter(entity => entity === action.source) : [];
        let targets = plannedContacts
          ? [...new Set([...plannedContacts.map(contact => Expanded.expansionEntity(ctx, contact)).filter(Boolean), ...plannedSelf])]
          : resolveTargets(ctx, action, eff.target);
        if(eff.target==='allEnemies' && action.card?.targetLimit!==undefined) targets=targets.slice(0,Math.max(0,evalNum(ctx,action,action.card.targetLimit,targets.length)));
        const singleTarget = targets.length === 1 && eff.target !== 'allEnemies';
        targets = ElementTargets(ctx, action.source, eff, Expanded.effectCarrier(action.card, eff), targets); // element identity (W25): a fire card reaches every enemy
        const spread = singleTarget && targets.length > 1;
        for (const t of targets) {
          if (!Expanded.expansionTargetPresent(ctx, t)) continue;
          const bonus = (action.meta?.abilityChargeDamageEffect || 0) + (h === 0 && t === targets[0] ? action.meta?.abilityChargeDamage || 0 : 0);
          const base = evalNum(ctx, action, eff.amount, 0, t) + bonus;
          const carrier = { ...Expanded.effectCarrier(action.card, eff), ...(eff.attack ? { attack: eff.attack } : {}),
            damageSchool: eff.damageSchool || action.card?.damageSchool,
            tags: action.card?.tags || attackTags,
            combatProfile: Expanded.effectCarrier(action.card, eff).combatProfile,
            combatRiderTargets,
            proposalTargetDecisions: action.meta
              ? (action.meta.proposalTargetDecisions ||= {})
              : {},
            energySpent: action.meta?.energySpent || 0,
          };

          attachFlatBreakToCarrier(carrier, eff, h);
          if (action.card?.rangeLineage) carrier.rangeContactId=RangeLineage.inheritedContactId(ctx,action,t);
          if (singleTarget) carrier.elementSpread = spread; // fire's spread is decided once for the whole op
          if (spread && t !== targets[0]) { delete carrier.rangePlan; delete carrier.rangeContactId; } // fire's spread: the other enemies were not in the card's range plan; the live band decides
          if (plannedContacts) {
            const contact = plannedContacts.find(row => Expanded.expansionEntity(ctx, row) === t);
            if (contact) {
              carrier.expansionGroup = action.meta.expansionGroup;
              carrier.expansionContact = { index: contact.index, receipt: action.meta.expansionGroup.targets[contact.key].receipt };
              const serial = action.meta.expansionGroup.manualCounterSerials?.[ctx.playerIdForEntity?.(t) || 'player'];
              if (serial) carrier.manualCounterSerial = serial;
              if (contact.crit) carrier.critMultiplier = contact.crit;
            }
          }
          if (Array.isArray(carrier.appliedStatusEffects)) {
            carrier.appliedStatuses = carrier.appliedStatusEffects
              .filter(effect => !['self', 'owner', 'ally'].includes(effect.target)
                && (!effect.if || Triggers.evalPredicate(ctx, effect.if, { ...action, target: t })))
              .map(effect => effect.status);
          }
          const hpBefore = t.hp, eventStart = ctx.eventLog?.length || 0;
          // A skill feat's critical hit (SPEC §13.4o), rolled per hit and target.
          const crit = plannedContacts ? 0 : rollCrit(ctx, action.source, attackTags, { targetId: t.id, target: t, cardId: carrier?.cardId });
          if (crit) carrier.critMultiplier = crit;
          dealElementalHit(ctx, action.source, t, base, carrier, (from, to, amount) => applyAttackDamage(ctx, from, to, amount, attackTags, carrier),
            (to, amount) => applyLoseHp(ctx, to, amount, 'lightning backlash', { targetStatusesBefore: structuredClone(to.statuses || {}), sourceId: to.id })); // lightning, Bedrock, Damp (SPEC 4.7)
          // Element identity (W25): a lightning hit on one target also chains to one other enemy at half the hit (same door as the first hit).
          if (singleTarget) ElementChain(ctx, action.source, t, carrier, (from, to, chained) => applyAttackDamage(ctx, from, to, base, attackTags, chained),
            (ctx.eventLog || []).slice(eventStart).some(event => event.type === 'damageDealt' && event.targetId === t.id && !event.evaded));
          if (h === 0 && t === targets[0] && t.alive && action.meta?.abilityChargeBreak) dealPoiseDamage(ctx, t, action.meta.abilityChargeBreak, { cause: 'charge:break' });
          // Owner, 2026-11-14 (Wave 2.5): a Sweep also strikes every other enemy in range at half this hit's damage (a card that already strikes everyone needs none).
          if (configuredCombat(ctx) && targets.length === 1 && eff.target !== 'allEnemies') for (const other of SweepSplashTargets(ctx, action.source, t, carrier, splashSide(ctx, t)))
            applyAttackDamage(ctx, action.source, other, base, attackTags, SplashCarrier(ctx, action.source, carrier));
          // An enemy blow that draws blood rocks the player by
          // balance.poise.playerImpactPerHit — the one impact the shipped
          // fight has (plan phase 8, SPEC §13.4k).
          if (!configuredCombat(ctx) && !carrier.combatReaction && t.kind === 'player' && action.source && action.source.kind === 'enemy' && t.alive && t.hp < hpBefore) {
            const perHit = ((ctx.registries.balance || {}).poise || {}).playerImpactPerHit;
            if (Number.isInteger(perHit) && perHit > 0) {
              dealPoiseDamage(ctx, t, perHit);
              ctx.emit('impactDealt', { sourceId: action.source.id, targetId: t.id, amount: perHit, ...(t.poiseMeter ? { poiseMeter: { value: t.poiseMeter.value, max: t.poiseMeter.max } } : {}), ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(t) } : {}) });
            }
          }
        }
      }
      return;
    },
    block: (ctx, action, eff) => {
      let gained = 0;
      for (const t of resolveTargets(ctx, action, eff.target)) {
        const base = evalNum(ctx, action, eff.amount, 0, t);
        // Stance entry and restoration already own their lane and exact budget.
        if (action.card?.proposalProtectionFloor || ctx.combatExpansionVersion === 2 && (action.meta?.stanceEntry || action.meta?.stanceRestore)) {
          gainBlockAmount(ctx, t, Math.max(0, Math.floor(base)), { ...action.card, cardId: null, syntheticDefense: true }, false);
        } else {
          const chargeBlock = action.meta?.abilityChargeBlock || 0;
          gained += gainBlock(ctx, t, base + chargeBlock, action.card);
        }
      }
      ApplyBlockMatchupStacks(ctx, action, gained);
      return;
    },
    gainBarrier: (ctx, action, eff) => {
      for (const t of resolveTargets(ctx, action, eff.target)) {
        const base = evalNum(ctx, action, eff.amount, 0, t);
        if (action.card?.proposalProtectionFloor || ctx.combatExpansionVersion === 2 && (action.meta?.stanceEntry || action.meta?.stanceRestore)) {
          gainBarrierAmount(ctx, t, Math.max(0, Math.floor(base)), action.card);
        } else gainBarrier(ctx, t, base + (action.meta?.abilityChargeBlock || 0), action.card);
      }
      return;
    },
    wardDamage: (ctx, action, eff) => {
      for (const t of resolveTargets(ctx, action, eff.target)) {
        const row = action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(t) || t.id];
        if (row?.receipt?.avoided) continue;
        if (splitSmashPressure(ctx, action, t, row)) continue;
        // Ward off (ward.enabled:false): Ward damage drains Poise instead, with the multipliers the Ward path applies.
        if (fixCoreWardDisabled(ctx) && t.persistentPoise) {
          const drained = drainFixCorePoise(ctx, action.source, t, evalNum(ctx, action, eff.amount, 0, t)
            * (ctx.combatExpansionVersion === 2 ? Matchups.stancePressureMultiplier(ctx, action.source, t, action.card, row?.receipt?.counterAttack) : 1)
            * (!action.card?.combatWardEdgeApplied && action.card?.combatProfile?.camp === 'spell' && action.card?.combatProfile?.damageType === 'piercing' ? 1.25 : 1),
            // The card decides the Defend floor (its magic and Smash rules); only Poise damage with no card at all is treated as physical.
            action.card, row?.receipt?.blockBefore);
          // Same bookkeeping as the Ward path, recorded as the Poise pressure it now is.
          trackOwnPressure(ctx, action, t, 'poiseDealt', drained);
          creditKnowledgeImpact(ctx, t, drained);
          continue;
        }
        const spent = Control.spendPersistentWard(ctx, t,
        evalNum(ctx, action, eff.amount, 0, t) * (ctx.combatExpansionVersion === 2 ? Matchups.stancePressureMultiplier(ctx, action.source, t, action.card, row?.receipt?.counterAttack) : 1) * (!action.card?.combatWardEdgeApplied && action.card?.combatProfile?.camp === 'spell' && action.card?.combatProfile?.damageType === 'piercing' ? 1.25 : 1), { sourceId: action.source?.id });
        trackOwnPressure(ctx, action, t, 'wardDealt', spent.spent);
        creditKnowledgeImpact(ctx, t, spent.spent);
      }
      return;
    },
    buildup: (ctx, action, eff) => {
      for (const t of plannedStatusTargets(ctx, action, eff)) {
        if (eff.chance !== undefined && !Control.rollStatusChance(ctx, eff.chance, { advantage: eff.advantage, disadvantage: eff.disadvantage, stream: 'statusPressure', event: { status: eff.status, targetId: t.id, sourceId: action.source?.id } }).success) continue;
        const authored = evalNum(ctx, action, eff.amount, 0, t);
        const cinder = ctx.combatExpansionVersion === 2 && action.source ? Blight.ashenBlightSpellBuildup(ctx, action.source,
          { cycleKey: String(action.source.combatOwnerCycle || 0), school: action.card?.combatProfile?.school, buildups: [{ status: eff.status, amount: authored }] }) : null;
        const pressure = Control.applyStatusPressure(ctx, t, eff.status,
          authored + spellAuthoredStatusBonus(ctx, action, authored) + (cinder?.amount || 0) + (action.meta?.abilityChargeBuildup || 0), action.source,
          { camp: eff.camp || action.card?.combatProfile?.camp, actionKey: action.meta?.expansionGroup?.key || `${ctx.turn}:${action.card?.instanceId || 'effect'}`,
            recoveryProfile: eff.recoveryProfile, traits: eff.traits });
        const row = action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(t) || t.id];
        if (row?.receipt) Matchups.recordTacticalStatus(row.receipt, pressure);
      }
      return;
    },
    gainPoise: gainPoiseOrWard,
    gainWard: gainPoiseOrWard,
    // Poise is refilled (never guarded by this op): the twin of gainWard's restore.
    restorePoise: (ctx, action, eff) => {
      for (const t of resolveTargets(ctx, action, eff.target)) {
        if (ctx.combatExpansionVersion !== 2 || !t.persistentPoise) continue;
        syncPoiseMaximum(ctx, t);
        Control.restorePersistentPoise(ctx, t, evalNum(ctx, action, eff.amount, 0, t), { onceKey: eff.oncePerCombat, source: 'card' });
      }
      return;
    },
    moveEngagement: (ctx, action, eff) => { Engagement.executeEngagementMovement(ctx, action); return; },
    swapRows: (ctx, action) => { SwapEnemyRows(ctx, action.target); return; }, // rows (W25-BANDS rule 7)
    pullEnemy: (ctx, action) => { PullEnemy(ctx, action.target); return; }, // Gale Pull (owner 2026-11-18 section 22)
    dodgeRoll: (ctx, action, eff) => {
      if (configuredCombat(ctx)) {
        if (configuredModule(ctx, 'stances')?.include?.includes('defend')) action.source.combatStance = { maneuver: 'defend', camp: 'physical' };
        return;
      }
      if (ctx.combatExpansionVersion === 2) { Matchups.prepareCombatEvade(ctx, action.source, action.card?.combatProfile?.evade || {}); return; }
      // The dodge (framework contract: Weight Class and Dodge Roll). Player
      // only — the class, Dexterity and the die live on the player's side of
      // the board. The engine rolls on its own stream; the framework decides
      // the check, the difficulty and the temporary guard, which lands as
      // Block through the same door every block does.
      const p = ctx.player;
      if (!action.source || action.source.id !== p.id) return;
      const roll = ctx.rng.int('misc', 1, ctx.registries.framework.dodgeDie());
      // No sheet reads as no Dexterity term (framework weight.js), never as
      // a number from the retired d20 scale.
      const finesseAttribute = PrimaryChannelAttribute(FINESSE_CHANNEL, ctx.registries);
      const dexterity = ctx.attributes ? ctx.attributes[finesseAttribute] : undefined;
      const stance = playerWeightClass(ctx);
      // The run's creation mode picks the Dexterity centre, so a sheet from an
      // older scale keeps its dodge (mechanics.dodgeRoll.dexterityCentreByMode).
      const attributeMode = ctx.attributeMode || undefined;
      const receipt = ctx.registries.framework.dodgeRoll({ roll, dexterity, attributeMode, weightClass: stance.weightClass });
      ctx.emit('dodgeRolled', {
        ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(p) } : {}),
        sourceId: p.id, roll, check: receipt.check, difficulty: receipt.difficulty,
        success: receipt.success, temporaryGuard: receipt.temporaryGuard, weightClass: stance.weightClass.id,
      });
      if (receipt.success && receipt.temporaryGuard > 0) gainBlock(ctx, p, receipt.temporaryGuard);
      return;
    },
    applyStatus: (ctx, action, eff) => {
      for (const t of plannedStatusTargets(ctx, action, eff)) {
        const stacks = ComputeStatusGrant(ctx, action, eff, t, evalNum(ctx, action, eff.stacks, 1, t));
        const held = t.statuses?.[eff.status]?.stacks || 0;
        statuses.applyStatus(ctx, t, eff.status, stacks, action.source, {
          tags: [...(eff.tags || []), ...(action.card?.cardTags || action.card?.tags || [])]
        });
        // `thisTurn` (a card upgrade's temporary stat boost): the stacks leave again at the end of the owner's turn (statuses.ClearTurnBoosts).
        // `turnBoostBases` is what the owner holds apart from the boost; a permanent gain of the same status while boosted raises it.
        if (eff.thisTurn === true) {
          t.turnBoosts ||= {}; t.turnBoostBases ||= {};
          if (!(eff.status in t.turnBoosts)) t.turnBoostBases[eff.status] = held;
          t.turnBoosts[eff.status] = (t.turnBoosts[eff.status] || 0) + stacks;
        } else if (t.turnBoosts?.[eff.status] !== undefined && t.turnBoostBases?.[eff.status] !== undefined) {
          t.turnBoostBases[eff.status] += Math.max(0, (t.statuses?.[eff.status]?.stacks || 0) - held);
        }
        proposalThreshold(ctx,t);
        if (ctx.combatExpansionVersion === 2) {
          const row = action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(t) || t.id];
          if (row?.receipt) Matchups.recordTacticalStatus(row.receipt, { accepted: stacks });
          if (eff.status === 'grounded') Control.groundStatusPressure(ctx, t);
        }
      }
      return;
    },
    // A live attribute change (W25-L): +/- `amount` to one attribute for the rest of the fight, or until the end of the owner's turn with
    // `thisTurn`; everything derived from it follows at once (engine/liveStats.js) and returns when the fight ends.
    // Read as an entity modifier by model/passiveTriggers.js; nothing to do when run as an event effect.
    modifier: () => undefined,
    changeAttribute: (ctx, action, eff) => {
      for (const t of resolveTargets(ctx, action, eff.target)) {
        ChangeAttribute(ctx, t, eff.attribute, Math.trunc(evalNum(ctx, action, eff.amount, 0, t)), { thisTurn: eff.thisTurn === true });
      }
      return;
    },
    removeStatus: (ctx, action, eff) => {
      for (const t of resolveTargets(ctx, action, eff.target)) {
        statuses.removeStatus(ctx, t, eff.status, { reason: 'consumed', ...(eff.amount !== undefined ? { amount: Math.max(0, evalNum(ctx, action, eff.amount, 0, t)) } : {}) });
        trimCombatStances(ctx,t);
      }
      return;
    },
    grantCardCharge: (ctx, action, eff) => {
      for (const target of resolveTargets(ctx, action, eff.target)) {
        const charge = { ...eff };
        for (const field of ['damage', 'manaDiscount', 'block', 'heal', 'break', 'buildup']) if (eff[field] !== undefined) charge[field] = Math.max(0, evalNum(ctx, action, eff[field], 0, target));
        grantAbilityCharge(target, charge);
      }
      return;
    },
    castLinkedSpell: (ctx, action, eff) => {
      if((action.meta?.linkedDepth || 0)>=8) throw new Error('Linked spell recursion exceeds bound');
      const linked=ctx.registries.cards.get(eff.card);
      for(const effect of linked.effects || []) ctx.enqueue({...action,effect,card:{...action.card,...linked,cardId:linked.id},meta:{...action.meta,linkedDepth:(action.meta?.linkedDepth || 0)+1}});
      return;
    },
    addBurden: (ctx, action, eff) => {
      for(const enemy of resolveTargets(ctx,action,eff.target)) {if(enemy.kind!=='enemy') throw new Error('Burden targets enemies only');addEnemyBurden(ctx,enemy,eff.card,evalNum(ctx,action,eff.count,1),eff.pile || 'draw');}return;
    },
    revealIntent: (ctx, action, eff) => {
      for (const enemy of resolveTargets(ctx, action, eff.target)) {
        if (enemy.kind !== 'enemy') continue;
        const until = ctx.turn + Math.max(1, Math.min(10, evalNum(ctx, action, eff.amount, 1)));
        const owner = action.owner || action.source;
        const ownerId = typeof owner === 'string' ? owner : ctx.playerIdForEntity?.(owner) || owner?.id || ctx.playerKey;
        if (!ownerId) throw new Error('Read Intent requires an owning player');
        enemy.proposalIntentRevealedUntilByOwner ||= {};
        enemy.proposalIntentRevealedUntilByOwner[ownerId] = until;
        ctx.emit('intentRevealed', { targetId: enemy.id, ownerId, until });
      }
      return;
    },
    modifyCards: modifyOrMoveCards,
    moveCards: modifyOrMoveCards,
    draw: (ctx, action, eff) => {
      const amount = Math.max(0, evalNum(ctx, action, eff.amount, 1));
      if (ctx.drawCardsFor) ctx.drawCardsFor(action.owner || action.source, amount);
      else drawCards(ctx, amount);
      return;
    },
    discard: (ctx, action, eff) => {
      const n = Math.max(0, evalNum(ctx, action, eff.amount, 1));
      inOwnerSeat(ctx, action, (seated) => {
        if (eff.choose) requestAbilityDiscard(seated, action, n);
        else discardFromHand(seated, n, { random: !!eff.random });
      });
      return;
    },
    exhaust: (ctx, action, eff) => {
      if (eff.self)
      {
        inOwnerSeat(ctx, action, (seated) =>
        {
          const selfInstanceId = action.meta?.selfCard;
          if (selfInstanceId)
          {
            const { piles, events, reasons } = effectLifecycleConfig;
            for (const pileName of piles.exhaustSelfSources)
            {
              const pile = seated.piles?.[pileName];
              if (!Array.isArray(pile))
              {
                continue;
              }
              const at = pile.findIndex((card) => card.instanceId === selfInstanceId);
              if (at < 0)
              {
                continue;
              }
              const [card] = pile.splice(at, 1);
              seated.piles[piles.exhaust].push(card);
              seated.emit(events.cardExhausted, {
                cardInstanceId: card.instanceId,
                cardId: card.cardId,
                reason: reasons.effect,
              });
              return;
            }
          }
          if (seated.pendingAbilityPlay?.instance)
          {
            seated.pendingAbilityPlay.exhaustSelf = true;
          }
        });
        return;
      }
      const n = Math.max(0, evalNum(ctx, action, eff.amount, 1));
      inOwnerSeat(ctx, action, (seated) => {
        for (let i = 0; i < n && seated.piles.hand.length > 0; i++) {
          const idx = eff.random ? Math.floor(seated.rng.float('misc') * seated.piles.hand.length) : seated.piles.hand.length - 1;
          const card = seated.piles.hand.splice(idx, 1)[0];
          seated.piles.exhaust.push(card);
          seated.emit('cardExhausted', { cardInstanceId: card.instanceId, cardId: card.cardId, reason: 'effect' });
        }
      });
      return;
    },
    addCard: (ctx, action, eff) => {
      ctx.registries.cards.get(eff.card); // throws on dangling id
      if (!CardEntersPlace(ctx.registries, eff.card, CardPlaces.hand)) return;
      const count = Math.max(1, evalNum(ctx, action, eff.count, 1));
      const pileName = eff.pile || 'discard';
      inOwnerSeat(ctx, action, (seated) => {
        for (let i = 0; i < count; i++) {
          const inst = { instanceId: seated.nextInstanceId(), cardId: eff.card, upgraded: false };
          const pile = seated.piles[pileName];
          if (!pile) throw new Error(`Unknown pile '${pileName}'`);
          if (pileName === 'hand' && pile.length >= seated.handMax) {
            seated.piles.discard.push(inst);
            seated.emit('cardDiscarded', { cardInstanceId: inst.instanceId, cardId: inst.cardId, reason: 'handFull' });
            continue;
          }
          const position = eff.position || 'random';
          if (position === 'top') pile.unshift(inst);
          else if (position === 'bottom') pile.push(inst);
          else pile.splice(Math.floor(seated.rng.float('shuffle') * (pile.length + 1)), 0, inst);
        }
      });
      return;
    },
    gainEnergy: (ctx, action, eff) => {
      // `funded` is the part that already paid the card's own price (owner, 2026-10-13: restores break even).
      const n = Math.max(0, evalNum(ctx, action, eff.amount, 1) - (Number(eff.funded) || 0));
      ctx.player.energy += n;
      ctx.emit('energyGained', { amount: n });
      return;
    },
    restoreStamina: (ctx, action, eff) => {
      for (const t of resolveTargets(ctx, action, eff.target)) {
        const amount = Math.max(0, Math.min(t.maxStamina - t.stamina, Math.max(0, evalNum(ctx, action, eff.amount, 1))));
        t.stamina += amount; ctx.emit('staminaRecovered', { targetId: t.id, amount, reason: 'effect', ...seatOf(ctx, t) });
      }
      return;
    },
    restoreMana: (ctx, action, eff) => {
      // BY an amount, or TO a floor (plan phase 7's floorOrFull rest): a pool
      // under the floor rises to it; one already at or above it fills.
      const toFloor = eff.toFloorPct !== undefined;
      // `funded` is the part that already paid the card's own price (owner, 2026-10-13: restores break even).
      const n = toFloor ? 0 : Math.max(0, evalNum(ctx, action, eff.amount, 1) - (Number(eff.funded) || 0));
      const pct = toFloor ? Math.max(0, evalNum(ctx, action, eff.toFloorPct, 0)) : 0;
      for (const t of resolveTargets(ctx, action, eff.target)) {
        const before = t.mana;
        if (toFloor) {
          const floor = Math.min(t.maxMana, Math.floor((t.maxMana * pct) / 100));
          t.mana = before >= floor ? t.maxMana : floor;
        } else {
          t.mana = Math.min(t.maxMana, t.mana + n);
        }
        ctx.emit('manaRestored', { targetId: t.id, amount: t.mana - before, ...seatOf(ctx, t) });
      }
      return;
    },
    loseHp: (ctx, action, eff) => {
      for (const t of resolveTargets(ctx, action, eff.target)) {
        // `cause` labels the hpLost event (e.g. 'proc:bleed') so the damage
        // record can attribute the loss — display + instruments read it.
        let amount = Math.max(0, evalNum(ctx, action, eff.amount, 0, t));
        // Enemy weaknesses (SPEC 5.3): a burn or venom tick (its stacks formula) and a bleed or frost burst (its proc cause) hit a weak enemy harder.
        const tickStatus = eff.amount?.f === 'stacks' ? eff.amount.status : String(eff.cause || '').startsWith('proc:') ? eff.cause.slice(5) : null;
        const tickMultiplier = tickStatus && amount > 0 ? weaknessTickMultiplier(ctx, t, tickStatus) : 1;
        if (tickMultiplier !== 1) { amount = Math.floor(amount * tickMultiplier); ctx.emit('weaknessTriggered', { targetId: t.id, to: tickStatus, effect: 'tick', amount: Math.round((tickMultiplier - 1) * 100) }); }
        if (eff.nonlethal && amount >= t.hp) throw new Error('Not enough HP for a nonlethal offering');
        applyLoseHp(ctx, t, amount, eff.cause || 'effect', action.meta?.killReceipt || { targetStatusesBefore: structuredClone(t.statuses || {}), sourceId: action.source?.id, ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(action.source) } : {}) });
        if (eff.offering && amount > 0) {
          recordAbilityOffering(t, amount);
          ctx.emit('hpOfferingPaid', { amount, cost: amount, sourceId: t.id, targetId: t.id, ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(t), playerId: ctx.playerIdForEntity(t) } : {}) });
        }
      }
      return;
    },
    heal: (ctx, action, eff) => {
      // `ctx.healMult` is the run-level door's (createRunContext): a rest's
      // heal scaled by the custom mod and the restHealMult passive. A fight
      // never sets it and reads 1. Under a multiplier the amount is floored
      // ONCE, after it — a percentage of max HP floored first and again after
      // the multiplier would heal less than the single-floor rule it replaces
      // (the review of #1195: 50 × 35% × 1.15 is 20, not 19).
      const mult = typeof ctx.healMult === 'number' ? ctx.healMult : 1;
      for (const t of resolveTargets(ctx, action, eff.target)) {
        const base = eff.ashenBlightBaseAmount ?? eff.amount;
        const nominal = evalRaw(ctx, action, base, 0, t);
        const percentage = ctx.combatExpansionVersion === 2 && nominal > 0
          ? (ctx.restorationModifierPercent?.(t, 'hp') || 0) + (eff.ashenBlightBonusPct || 0) : 0;
        const amount = Math.max(0, Math.floor(nominal * mult * (1 + percentage / 100)));
        const healing=proposalHealingPlan(ctx,t,Math.floor((amount + Ratings.cardRatingBonus(ctx, action.source, action.card, 'heal', amount) + (action.meta?.abilityChargeHeal || 0)) * stanceEffectiveness(ctx, action.source, action.card) * FluxMultiplier(ctx, action.source, action.card)),eff.damageType || action.card || {});
        if(healing.damage) applyLoseHp(ctx,t,healing.damage,'healingInversion');
        applyHeal(ctx, t, healing.healing);
      }
      return;
    },
    shuffleDiscardIntoDraw: (ctx, action, eff) => {
      inOwnerSeat(ctx, action, reshuffleDiscardIntoDraw);
      return;
    },
    enterStance: (ctx, action, eff) => {
      // A chosen stance (Warrior's Vow) is the play intent's pick, validated
      // before the card was paid for (model/cardChoices.js) and carried on meta.
      const stanceId = eff.choose ? action.meta && action.meta.choice : eff.stance;
      if(eff.maneuver || eff.choose==='maneuver') {
        const maneuver=eff.maneuver || stanceId;if(!MANEUVERS.includes(maneuver))throw new Error('Choose a valid maneuver');
        for(const entity of resolveTargets(ctx,action,eff.target || 'self')) {
          // The pick, not the card's own maneuver, is the stance the figure ends in. Already there (a Defend pick on a card
          // that resolved in Defend): nothing to change, so the per-card Defend restore does not run twice. A different pick
          // keeps the entry grant of the stance entered: choosing the stance is the card's point (numbers as on dev).
          if(stanceOf(entity.combatStance)?.maneuver===(maneuver==='prepared'?'casting':maneuver)) continue;
          const carrier={...action.card,combatProfile:{...action.card?.combatProfile,maneuver,stanceTrigger:true,range:action.card?.combatProfile?.range || 'melee',camp:action.card?.combatProfile?.camp || 'physical'},stanceFromEffect:true};
          Matchups.setCombatStance(ctx,entity,carrier);
        }
        return;
      }
      // BOUNDARY (#1449 review, Codex P2): only a played card supplies a
      // choice. The validator checks `choose` wherever enterStance may appear
      // (stance onEnter, status hooks, enemy moves...), but no shipped row
      // outside Warrior's Vow's card effects uses it. Such a row resolves
      // here with no pick and fails loudly rather than entering a guessed
      // stance (tests/warriors-vow.test.mjs pins the throw).
      if (eff.choose && stanceId == null) throw new Error(`enterStance choose '${eff.choose}' needs a play choice; only a played card supplies one`);
      const def = ctx.registries.stances.get(stanceId);
      // Entering a stance by card is a real stance change: the Core combat stance follows the stance row's maneuver
      // (the same setter a maneuver card uses), so the sprite, icon, benefits and matchups all read it.
      const followCombatStance = () => {
        if (!def.maneuver) return;
        // Already in that stance (the card's own maneuver put the figure there): nothing to change, and the setter's
        // per-accepted-card Defend restore must not run a second time.
        if (stanceOf(ctx.player.combatStance)?.maneuver === def.maneuver) return;
        const carrier = { ...action.card, combatProfile: { ...action.card?.combatProfile, maneuver: def.maneuver, stanceTrigger: true,
          range: action.card?.combatProfile?.range || 'melee', camp: action.card?.combatProfile?.camp || 'physical' },
          // A registry stance entry pays no maneuver entry grant (the card does not show one): only the stance changes.
          registryStanceEntry: true, stanceFromEffect: true };
        Matchups.setCombatStance(ctx, ctx.player, carrier);
      };
      if (ctx.player.stanceId === stanceId) { followCombatStance(); return; } // already in it: no registry change (StS)
      if (ctx.player.stanceId) {
        ctx.emit('stanceExited', { stance: ctx.player.stanceId });
      }
      ctx.player.stanceId = stanceId;
      ctx.emit('stanceEntered', { stance: stanceId, playerId: ctx.playerKey || ctx.player.id });
      followCombatStance();
      for (const onEnter of def.onEnter || []) {
        ctx.enqueue({ effect: onEnter, source: ctx.player, owner: ctx.player, target: action.target, meta: action.meta });
      }
      return;
    },
    poiseDamage: (ctx, action, eff) => {
      for (const t of resolveTargets(ctx, action, eff.target)) {
        const row = action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(t) || t.id];
        if (row?.receipt?.avoided) continue;
        if (splitSmashPressure(ctx, action, t, row)) continue;
        const multiplier = Matchups.matchupPoiseMultiplier(ctx, action.source, t, action.card);
        const authored = evalNum(ctx, action, eff.amount, 0, t);
        const bonus = ctx.combatExpansionVersion === 2 ? Blight.ashenBlightMartialPoise(ctx, action.source,
          { cycleKey: String(action.source?.combatOwnerCycle || 0), camp: action.card?.combatProfile?.camp, authoredPoise: authored }) : 0;
        // A Core 2 Counter return carries its advantage in the return itself (SPEC §17): its Poise is delivered as computed.
        const amount = fixCoreEnabled(ctx) && action.card?.counterReturnAttack ? Math.max(0, Math.floor(authored))
          : Math.ceil((authored + bonus) * multiplier * (ctx.combatExpansionVersion === 2 ? Matchups.stancePressureMultiplier(ctx, action.source, t, action.card, row?.receipt?.counterAttack) : 1));
        // Impact doubles only the Poise that passed the target's Poise guard.
        const guardBefore = Number.isFinite(t?.poiseGuard) ? Math.max(0, Math.floor(t.poiseGuard)) : 0;
        // Block at the hit: the card's own (its action receipt), or for a trigger on a landed hit (a relic: the Forsaken Medallion) that hit's damageDealt.
        const hit = action.meta?.event?.targetId === t.id && Number.isFinite(action.meta.event.blockRemaining) ? action.meta.event : null;
        const blockAtHit = row?.receipt?.blockBefore ?? (hit ? (hit.blocked || 0) + hit.blockRemaining : 0);
        dealPoiseDamage(ctx, t, amount, { knowledgeMatchup: multiplier > 1, carrier: action.card, source: action.source, blockAtHit });
        const guardAfter = Number.isFinite(t?.poiseGuard) ? Math.max(0, Math.floor(t.poiseGuard)) : 0;
        trackOwnPressure(ctx, action, t, 'poiseDealt', landedPoise(ctx, amount - (guardBefore - guardAfter)));
      }
      return;
    },
    stagger: (ctx, action, eff) => {
      for (const t of resolveTargets(ctx, action, eff.target)) {
        const origin = action.meta?.triggeredBy
          ?? (action.card?.cardId ? { kind: 'card', id: action.card.cardId, ownerId: action.source?.id } : null);
        breakEnemy(ctx, t, origin);
      }
      return;
    },
    arcaneBuildup: (ctx, action, eff) => {
      // Buildup poured directly (plan phase 8): `pct` of each target's OWN
      // threshold, or `amount` points; the school is the firing event's (a
      // break's), else arcane. Immune and locked targets refuse by name.
      const school = (action.meta && action.meta.event && action.meta.event.school) || 'arcane';
      // A PERCENT IS OF THE FIRING EVENT'S THRESHOLD, not the recipient's: the
      // Goldbough spreads half of the meter that just broke. Read from each
      // recipient instead, breaking an 8-point meter poured 10 into a 20-point
      // foe (Codex, #1203). Without an event to read, the recipient's own
      // threshold is the only scale there is.
      const firedThreshold = action.meta && action.meta.event && action.meta.event.threshold;
      for (const t of resolveTargets(ctx, action, eff.target)) {
        if (usesSingleBreakMeter(ctx)) {
          // Version 1 has one break meter (Poise) and retires arcaneExposure; the same amount fills Poise.
          const threshold = Number.isFinite(firedThreshold) ? firedThreshold : t.poiseMeter?.max || 0;
          const amount = eff.pct !== undefined ? Math.floor(threshold * evalNum(ctx, action, eff.pct, 0, t) / 100) : evalNum(ctx, action, eff.amount, 0, t);
          dealPoiseDamage(ctx, t, amount);
          continue;
        }
        addArcaneExposure(ctx, action.source, t, {
          school,
          amountFor: (cfg) => (eff.pct !== undefined
            ? Math.floor(((Number.isFinite(firedThreshold) ? firedThreshold : cfg.threshold) * evalNum(ctx, action, eff.pct, 0, t)) / 100)
            : evalNum(ctx, action, eff.amount, 0, t)),
        });
      }
      return;
    },
});

function runOpcode(ctx, action, eff) {
  if (runGuardStackOpcode(ctx, action, eff)) return;
  if (eff.op === 'addCinders' && ctx.player && !ctx.run) {
    const amount = Math.max(0, evalNum(ctx, action, eff.amount, 0));
    ctx.proposalRewards ||= { cinders: 0 };
    ctx.proposalRewards.cinders += amount;
    if (ctx.playerKey) {
      ctx.proposalRewards.byPlayer ||= {};
      ctx.proposalRewards.byPlayer[ctx.playerKey] = (ctx.proposalRewards.byPlayer[ctx.playerKey] || 0) + amount;
    }
    ctx.emit('cindersChanged', { amount, total: ctx.proposalRewards.cinders, combatReward: true });
    return;
  }
  if (RUN_OPCODES.includes(eff.op)) {
    runRunOpcode(ctx, action, eff);
    return;
  }
  if (!COMBAT_OPCODES.includes(eff.op)) {
    throw new Error(`Unknown opcode '${eff.op}'`);
  }

  const handler = OPCODE_HANDLERS[ACTION_HANDLER_IDS[eff.op]];
  if (!handler) throw new Error(`Opcode '${eff.op}' has no implementation`);
  handler(ctx, action, eff);
}

/** Validate all authored HP payments before any card, resource, queue or RNG change. */
export function preflightCardHp(ctx, def, source, target, meta) {
  const counters = ctx.rng?.getCounters();
  const remaining = new Map();
  try {
  for (const effect of def.effects || []) {
    if (effect.op !== 'loseHp') continue;
    const action = { effect, source, owner: source, target, card: def, meta };
    if (effect.if && !Triggers.evalPredicate(ctx, effect.if, action)) continue;
    for (const entity of resolveTargets(ctx, action, effect.target)) {
      const amount = Math.max(0, evalNum(ctx, action, effect.amount, 0, entity)) * Math.max(0, evalNum(ctx, action, effect.repeat, 1));
      const hp = remaining.get(entity) ?? entity.hp;
      if (effect.nonlethal && amount >= hp) throw Object.assign(new Error('Not enough HP for a nonlethal offering'),
        { playRefusal: { reason: 'cost', resource: 'hp', need: (entity.hp - hp) + amount + 1, have: entity.hp } });
      remaining.set(entity, Math.max(0, hp - amount));
    }
  }
  } finally { if (counters) ctx.rng.restoreCounters(counters); }
}

// ---------------------------------------------------------------------------
// Run-level opcodes (events, shops, rewards reuse the same DSL — SPEC §3.4)
// ---------------------------------------------------------------------------

export const RUN_OPCODE_HANDLERS = Object.freeze({
    addCinders: (ctx, action, eff) => {
      const run = ctx.run;
      const n = evalNum(ctx, action, eff.amount, 0);
      run.cinders = Math.max(0, run.cinders + n);
      ctx.emit('cindersChanged', { amount: n, total: run.cinders });
      return;
    },
    addCardToDeck: (ctx, action, eff) => {
      const run = ctx.run;
      ctx.registries.cards.get(eff.card); // throws on dangling id
      if (!CardEntersPlace(ctx.registries, eff.card, CardPlaces.hand)) return;
      run.deck.push({ instanceId: ctx.nextInstanceId(), cardId: eff.card, upgraded: false });
      recordCollectedCards(run);
      return;
    },
    removeCardFromDeck: (ctx, action, eff) => {
      const run = ctx.run;
      // Run-owned basics retire their slot; item grants remain equipment-owned.
      let idx = -1;
      if (eff.card) idx = run.deck.findIndex((c) => c.cardId === eff.card && canRemoveDeckCard(c));
      else if (eff.random) {
        const candidates = run.deck.map((c, i) => i).filter((i) => canRemoveDeckCard(run.deck[i]));
        idx = candidates.length ? candidates[Math.floor(ctx.rng.float('misc') * candidates.length)] : -1;
      }
      if (idx >= 0) removeDeckCard(run, run.deck[idx].instanceId);
      return;
    },
    // W25-R: an event that raises a card's rank (the shared rank-up service), on the card a seeded pick chooses. `cost` cinders are paid
    // only when a card rises, so a run that cannot rank cards (Legacy, or every card capped) keeps its purse.
    rankUpCard: (ctx, action, eff) => {
      const run = ctx.run;
      const candidates = RankUpReady(ctx.registries, run); // only a card the full-upgrade rule lets rise
      const cost = Number.isSafeInteger(eff.cost) && eff.cost > 0 ? eff.cost : 0;
      if (!candidates.length || run.cinders < cost) return;
      const chosen = eff.random ? ctx.rng.pick('misc', candidates) : candidates[0];
      RaiseCardRank(ctx.registries, run, chosen.instanceId);
      run.cinders -= cost;
      return;
    },
    upgradeCard: (ctx, action, eff) => {
      const run = ctx.run;
      const plan = smithingPlan(ctx.registries, run);
      // Since the item-upgrade redesign the plan also offers non-armament
      // items (no armamentId, no affectedCards); a card upgrade can only ride
      // an armament, so only those become candidates here.
      // AND ONLY AN ARMAMENT WITH CARDS IN THE DECK TODAY. A carried armament
      // with no live cards is a Smithing candidate (the Shrine previews it
      // through its authored roles), but a "random card" upgrade that landed
      // on it would set a tier and upgrade zero cards the player holds — the
      // choice promised a card (Codex, #535).
      // Core runs rewrite no cards, so a candidate's affectedCards is empty there; the cards a Core upgrade
      // changes are its simulated live-number rows (coreCardRows), and armor counts as well as weapons.
      const armaments = plan.candidates
        .filter((candidate) => candidate.core ? candidate.itemKind !== 'relic' : candidate.itemKind === 'armament')
        .map((candidate) => ({ candidate, cards: candidate.core ? coreAffectedCards(candidate.coreCardRows) : candidate.affectedCards }))
        .filter(({ cards }) => cards.length > 0)
        .filter(({ cards }) => !eff.card || cards.some((card) => card.cardId === eff.card))
        .map(({ candidate }) => ({ kind: 'armament', id: candidate.core ? candidate.itemRef : candidate.armamentId }));
      const ordinary = run.deck
        // Equipment-composed instances are excluded like sourceArmamentId
        // ones: a granted/weaponArt instance (grantedBy) is rebuilt from its
        // package on every reconcile, so a per-copy upgraded flag would not
        // survive an unequip/re-equip — its upgrade rides the armament. An
        // UNARMED role instance (equipmentRole without a source piece — the
        // unarmed Strikes and Evasive Guards) keeps its per-copy flag through
        // reconcile (loadout.js resets it only when a piece takes the slot),
        // so it stays a candidate. A card whose upgrade is not authored — the
        // pure Dodge Roll — is never one: the event would spend for nothing.
        .filter((card) => !card.sourceArmamentId && !card.grantedBy && (!eff.card || card.cardId === eff.card))
        // Core (card steps on): any card with a next step below the 10-upgrade cap; the event is free. Otherwise
        // only a card with an authored upgrade that is not upgraded yet.
        .filter((card) => (cardUpgradeStepsOn(run)
          ? freeCardUpgradeStep(run, ctx.registries, card) !== null
          : !card.upgraded && ctx.registries.cards.has(card.cardId) && !!ctx.registries.cards.get(card.cardId).upgrade))
        .map((card) => ({ kind: 'card', card }));
      const candidates = [...armaments, ...ordinary];
      if (candidates.length === 0) return;
      const chosen = eff.random ? ctx.rng.pick('misc', candidates) : candidates[0];
      if (chosen.kind === 'armament') {
        // A configured (Core) run only commits equipment upgrades inside a Smith service; this reward is one.
        const commit = () => commitSmithing(ctx.registries, run, chosen.id, undefined, { free: true });
        const receipt = gameProfileServiceActive(run, 'smith') ? commit() : withGameProfileService(run, 'smith', commit);
        ctx.emit('armamentSmithed', receipt);
      } else if (cardUpgradeStepsOn(run)) {
        applyFreeCardUpgrade(run, ctx.registries, chosen.card);
      } else {
        chosen.card.upgraded = true;
      }
      return;
    },
    addRelic: (ctx, action, eff) => {
      const run = ctx.run;
      let relicId = eff.id || null;
      if (!relicId && eff.random) {
        // Quest-pool relics are never "a random relic" — they are the named
        // reward of the choice that grants them (RELIC_POOLS, model/schemas.js).
        const pool = ctx.registries.relics.ids()
          .filter((id) => !run.relics.includes(id) && relicInRewardPool(ctx.registries.relics.get(id)));
        if (pool.length === 0) return;
        relicId = ctx.rng.pick('relicRewards', pool);
      }
      if (relicId && !run.relics.includes(relicId)) {
        ctx.registries.relics.get(relicId); // throws on dangling id
        run.relics.push(relicId);
        GrantRelicCardCopies(ctx.registries, run, relicId); // a copy relic queues its one-time copy door
        syncFlaskGrowth(ctx.registries, run); // growth chain: a relic source binds the moment it is held
        reconcileRunLoadoutHp(ctx.registries, run); // relic properties (maxMana1) raise the pools the moment it is held
      }
      return;
    },
    addFlask: (ctx, action, eff) => {
      const run = ctx.run;
      let flaskId = eff.id || null;
      if (!flaskId && eff.random) {
        const pool = ctx.registries.flasks.ids();
        if (pool.length === 0) return;
        flaskId = ctx.rng.pick('flaskRewards', pool);
      }
      if (flaskId) {
        acquireFlask(ctx.registries, run, flaskId);
      }
      return;
    },
    addFlaskCapacity: (ctx, action, eff) => {
      const run = ctx.run;
      const kind = eff.kind;
      if (!run.flaskCharges || !['hp', 'mana'].includes(kind) || !Number.isInteger(eff.amount) || eff.amount <= 0) return;
      run.flaskCharges.capacity += eff.amount;
      run.flaskCharges[kind] += eff.amount;
      run.flaskCharges[`${kind}Current`] += eff.amount;
      // THE MOMENT DOOR'S LEDGER LINE — not optional. Capacity is enforced as
      // base + grown + granted at the save shape (validateRunShape), so a
      // grant that raises capacity without recording itself makes the very
      // next save unaccountable and refused by name. The kind is deliberately
      // not recorded: under pool (D19) the grant's kind is spent the moment it
      // lands above, and the live split stays freely reallocatable at a grace.
      run.flaskCharges.granted += eff.amount;
      return;
    },
    loseMaxHpPct: (ctx, action, eff) => {
      const run = ctx.run;
      const pct = evalNum(ctx, action, eff.pct, 0);
      if (!Number.isInteger(run.maxHpAdjustment)) {
        throw new Error('loseMaxHpPct requires the run maxHpAdjustment ledger');
      }
      const before = run.maxHp;
      run.maxHp = Math.max(1, Math.floor(run.maxHp * (1 - pct / 100)));
      run.maxHpAdjustment += run.maxHp - before;
      run.hp = Math.min(run.hp, run.maxHp);
      return;
    },
    startCombat: (ctx, action, eff) => {
      const run = ctx.run;
      ctx.registries.encounters.get(eff.encounterId); // throws on dangling id
      run.combatEntered = eff.encounterId;
      return;
    },
    swapClass: (ctx, action, eff) => {
      const run = ctx.run;
      // Plan phase 5c: the core card is replaced (model/classSwap.js). A
      // random swap rolls on the 'misc' stream among every other class.
      const others = ctx.registries.classes.ids().filter((id) => id !== run.class);
      const classId = eff.random ? (others.length ? ctx.rng.pick('misc', others) : run.class) : eff.classId;
      swapRunClass(ctx.registries, run, classId);
      return;
    },
    refillFlasks: (ctx, action, eff) => {
      const run = ctx.run;
      // Plan phase 7: the grace refill is the `restFlasks` location rule's
      // effect on `arrived`. A top-up by construction (engine/encounters.js),
      // so a re-entry grants nothing twice; the receipt rides the context for
      // the screen's refill line.
      ctx.receipts = ctx.receipts || {};
      ctx.receipts.refill = applyGraceRefill(ctx.registries, run, ctx.refillOpts || {});
      return;
    },
});

// The actions vocabulary names each action's handler; every name must be a handler this module holds.
AssertVocabHandlers(VOCAB_KINDS.actions, { ...OPCODE_HANDLERS, ...RUN_OPCODE_HANDLERS });
const ACTION_HANDLER_IDS = Object.freeze(Object.fromEntries(
  VocabEntries(VOCAB_KINDS.actions)
    .filter((entry) => entry.handler !== undefined)
    .map((entry) => [entry.id, entry.handler]),
));

function runRunOpcode(ctx, action, eff) {
  const run = ctx.run;
  if (!run) {
    throw new Error(`Run-level opcode '${eff.op}' requires a run context (use executeRunEffects)`);
  }
  const handler = RUN_OPCODE_HANDLERS[ACTION_HANDLER_IDS[eff.op]];
  if (!handler) throw new Error(`Run opcode '${eff.op}' has no implementation`);
  handler(ctx, action, eff);
}

/**
 * createRunContext({ run, registries, rng }, opts) → the run-level door's
 * context: a player FACADE over the run's pools (hp / mana) so heal, loseHp
 * and restoreMana apply to the run through the same opcode bodies a fight
 * uses, an empty enemy list, an action queue and a trigger-state map. Combat
 * statistics ops are unavailable. Three doors share it: executeRunEffects
 * (event choices, shop purchases, rewards, flasks on the map), and the
 * location visit (engine/locations.js, plan phase 7), which mounts a place's
 * property rules on it and emits `arrived` / `rested` through the trigger
 * scan. `opts.healMult` scales every heal the context applies (the custom
 * mod's lesser healing × the run's restHealMult passive); `opts.refillOpts`
 * are handed to the refillFlasks opcode. Nothing here is persisted.
 */
export function createRunContext({ run, registries, rng }, { healMult = 1, refillOpts = {} } = {}) {
  const events = [];
  const facade = {
    id: 'player',
    kind: 'player',
    hp: run.hp,
    maxHp: run.maxHp,
    mana: run.mana,
    maxMana: run.maxMana,
    block: 0,
    statuses: {},
    stanceId: null,
    relicIds: [],
    counters: { cardsPlayedThisTurn: 0, cardsPlayedThisCombat: 0, attacksPlayedThisCombat: 0 },
    alive: run.hp > 0,
  };
  const ctx = {
    run,
    registries,
    rng,
    player: facade,
    enemies: [],
    piles: { draw: [], hand: [], discard: [], exhaust: [] },
    // The run context never draws; the retired fallback keeps the field a number.
    handMax: FALLBACK_HAND_MAX,
    queue: [],
    eventLog: events,
    _buffer: null,
    result: null,
    turn: 0,
    triggerState: new Map(),
    _idCounter: 0,
    healMult,
    refillOpts,
    receipts: {},
    // An effect's own event (`healed`, `manaRestored`, …) rides the trigger
    // bus, so a rule mounted on this context — a location's (engine/locations.js)
    // — hears what another rule did, as combat properties do. With nothing
    // mounted and no relics on the facade the scan finds no source and the
    // event is simply logged, as before.
    emit(type, payload) {
      Triggers.emitEvent(ctx, type, payload);
    },
    enqueue(a) {
      ctx.queue.push(a);
    },
    // Each run context starts its counter at 0, so an id is skipped while any
    // owned card (deck ∪ sideboard, §14.1) still holds it.
    nextInstanceId() {
      const owned = new Set([...(run.deck || []), ...(run.sideboard || [])].map((c) => c && c.instanceId));
      let id;
      do id = `run${++ctx._idCounter}`; while (owned.has(id));
      return id;
    },
  };
  return ctx;
}

/**
 * syncRunContext(ctx) — re-read the run's pools into the facade. A visit
 * lives across other doors (a level point assigned re-derives maxHp; a flask
 * charge moved), so a context that emits twice reads the run again before
 * the second emission rather than committing a stale copy over it.
 */
export function syncRunContext(ctx) {
  const { run, player } = ctx;
  player.hp = run.hp;
  player.maxHp = run.maxHp;
  player.mana = run.mana;
  player.maxMana = run.maxMana;
  player.alive = run.hp > 0;
  return ctx;
}

/** drainRunContext(ctx) — run the queue to empty (bounded), then write the facade back. */
export function drainRunContext(ctx) {
  let guard = 0;
  while (ctx.queue.length) {
    if (++guard > 1000) throw new Error('Run effect queue did not drain');
    executeAction(ctx, ctx.queue.shift());
  }
  ctx.run.hp = Math.min(ctx.player.hp, ctx.run.maxHp);
  ctx.run.mana = Math.min(ctx.player.mana, ctx.run.maxMana);
  return ctx;
}

/**
 * executeRunEffects({ run, registries, rng }, effects) → { events }.
 * Executes run-level effect lists (event choices, shop purchases, rewards)
 * outside combat. Combat statistics ops are unavailable, but damage / loseHp /
 * heal apply to the run's HP through a player facade so events like
 * "take 6 damage" and "heal 20% max HP" work.
 */
export function executeRunEffects({ run, registries, rng }, effects, meta = {}) {
  const ctx = createRunContext({ run, registries, rng });
  const facade = ctx.player;
  for (const eff of effects) {
    ctx.enqueue({ effect: eff, source: facade, owner: facade, target: facade, meta });
  }
  drainRunContext(ctx);
  return { events: ctx.eventLog };
}

/** Spend one permanent restorative charge and apply its authored run effects. */
export function useRunChargeFlask({ run, registries, rng, kind }) {
  const def = chargeFlaskDefinition(registries, kind);
  const currentKey = `${kind}Current`;
  if (!def || !run.flaskCharges || run.flaskCharges[currentKey] <= 0) {
    throw new Error(`No ${kind} flask charges`);
  }
  // Cracked Tear-style passives scale flask amounts (rounded up, SPEC §5.4).
  // The combat path does this in combat.js; a flask drunk on the map is the
  // same flask and the relic makes the same promise, so it scales here too.
  // The multiplier is applied at THIS call site rather than inside
  // executeRunEffects, because that function also runs event choices,
  // which flaskPowerMult has nothing to do with.
  const amountMult = passiveMult(registries, run.relics || [], 'flaskPowerMult');
  const result = executeRunEffects(
    { run, registries, rng },
    def.effects || [],
    amountMult !== 1 ? { amountMult } : {},
  );
  run.flaskCharges[currentKey] -= 1;
  result.events.unshift({ type: 'flaskUsed', flaskId: def.id, chargeKind: kind });
  return result;
}
