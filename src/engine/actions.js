import { GrantRelicCardCopies } from '../model/cardCopyService.js';
import { ChannelWeight } from '../model/damageChannels.js';
import { GearGainBonus, GearProps, GearState } from './gearReceipt.js';
import { GearHitRiders } from '../model/gearEffects.js';
import * as RangeLineage from './combatRangeLineage.js';
import { recordCollectedCards } from '../model/collectedCards.js';
import * as Engagement from './combatEngagement.js';
import { SwapEnemyRows, PullEnemy } from './bandRows.js';
import { resolveAttackHit } from './stanceHit.js';
import { evadeStackGain } from './stanceHit.js';
import { stanceEffectiveness, stanceOf } from '../model/stanceRules.js';
import { FightMagicShare, ForceRules } from '../model/elementIdentityRules.js';
import {
    fixCoreEnabled,
    protectionReceipt,
    fixCoreWardDisabled,
    damageReceipt,
    fixCoreStaggeredRules,
    fixCoreStaggeredStance,
    FixCoreBrokenRules,
    FixCoreWardBreaksAtZeroPoise,
    FixCoreWardHpPerStack,
    EffectiveWardHp,
    fixCorePierceRules,
    FixCoreWeaponPoiseRules,
    ReceiptPoiseLoss,
} from '../model/fixCoreMechanics.js';
import { BreakCombatant } from './brokenRule.js';
import { fixCoreRules } from '../model/fixCoreRulesCache.js';
import { weaponDamageBasis } from './cardBehavior.js';
import { MANEUVERS, trimCombatStances } from './concurrentStances.js';
import {
    proposalHitPlan,
    proposalAfterHit,
    proposalTargetPlan,
    applyProposalPlan,
    proposalThreshold,
    proposalHealingPlan,
} from './proposalStatusRuntime.js';
import { addEnemyBurden } from './enemyBurdens.js';
import { moveCards, hasCardChoice } from './cardZones.js';
import {
    SpellPoiseMultiplier,
    configuredCombat,
    configuredModule,
    profileDamageReceipt,
} from './gameProfileCombat.js';
import {
    BlockGainMultiplier,
    CounterReturnAmount,
    SweepSplashTargets,
    SplashCarrier,
    DefendPoiseFloor,
    HeldStance,
} from './stanceBenefits.js';
import { FluxMultiplier, FluxScale } from './elementFlux.js';
import { TriangleBlockMultiplier } from './triangleBlock.js';
import {
    ApplyElementReceipt,
    OnPoiseBreak,
    ElementTargets,
    ElementChain,
} from './elementIdentity.js';
import {
    gainCounterStacks,
    CounterStackGrant,
    gainReflectStacks,
    spendReflectStacks,
    reflectReturned,
} from './guardStacks.js';
import { weaknessTickMultiplier, weaknessesActive } from './weaknesses.js';
import { WEAKNESS_MANA, WEAKNESS_STAMINA } from '../model/enemyWeaknessRules.js';
import {
    counterBlockBonus,
    CounterStackRule,
    counterReturnSpent,
    paidCounterContact,
} from './counterRule.js';
import { rollD20Check } from './d20Chance.js';
import { ChangeAttribute } from './liveStats.js';
import { PoiseEnabled } from '../model/simpleCombatFlags.js';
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

import { stanceRulesFor } from '../model/stanceRules.js';
import { allocateInteger, taggedBonusFloor } from '../model/combatRules.js';
import { COMBAT_OPCODES, RUN_OPCODES, relicInRewardPool } from '../model/schemas.js';
import { FALLBACK_HAND_MAX } from '../model/statRows.js';
import { evaluate, evaluateRaw, isFormula } from '../model/formulas.js';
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
import {
    cardUpgradeStepsOn,
    freeCardUpgradeStep,
    applyFreeCardUpgrade,
} from '../model/cardUpgradeService.js';
import { coreAffectedCards } from '../model/smithingCore.js';
import { gameProfileServiceActive, withGameProfileService } from '../model/gameProfileRun.js';
import * as Properties from './properties.js';
import * as Ratings from './combatRatings.js';
import {
    ratingValue,
    isMagicalAttack,
    ratingDamageMultiplier,
    schoolResistanceMultiplier,
    persistentWardMaximum,
    persistentPoiseMaximum,
    canonicalDamageType,
    magicShareOf,
    magicDamageTypeOf,
    splitDamageTypesOf,
    splitContactParts,
    componentPartsOf,
    isForceHit,
    schoolOf,
} from '../model/combatRatings.js';
import { swapRunClass } from '../model/classSwap.js';
import { applyGraceRefill } from './encounters.js';
import { orderedReturn } from '../model/deckRules.js';
import { reviveTokenFor, reviveHp, adjustCount } from '../model/consumables.js';
import { reconcileWardBlock, wardBlockReceipt } from '../model/blockPresentation.js';
import { spellDefenseSplit } from '../model/spellDefense.js';
import {
    allowAbilityOnce,
    grantAbilityCharge,
    recordAbilityOffering,
    requestAbilityDiscard,
} from './abilityRiders.js';
import * as Matchups from './combatMatchups.js';
import { typedDefenseAmount } from './combatExpansionEquipment.js';
import { creditKnowledgeImpact } from './enemyKnowledge.js';

import * as Expanded from './combatExpansionActions.js';
import * as Control from './combatStatusControl.js';
import { isSpellCard, silencedStacks, combatProfileFor } from '../model/combatCardProfile.js';
import { RankUpReady, RaiseCardRank } from '../model/rankUpService.js';
import { syncWardMaximum, syncPoiseMaximum } from './combatPools.js';
export { syncWardMaximum, syncPoiseMaximum };
import * as Blight from './ashenBlight.js';
import { dealElementalHit } from './elementLightning.js';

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
export function spellDamageDealtMultiplier(ctx, source, carrier)
{
    if (!source || ctx.combatExpansionVersion === 2)
    {
        return 1;
    }
    // Read the modifier first: with none active the hit's camp never matters.
    const mult = statuses.getMult(ctx, source, 'spellDamageDealtMult');
    if (mult === 1)
    {
        return 1;
    }
    const profile = Matchups.combatProfileOf(carrier);
    const spell = profile
        ? ['spell', 'spells', 'magic', 'magical'].includes(profile.camp)
        : !!carrier && isMagicalAttack(ctx, carrier);
    return spell ? mult : 1;
}

/**
 * computeAttackDamage(ctx, source, target|null, base) → final integer damage.
 * Pure (no mutation). Pass target = null to preview without defender mods.
 */
export function computeAttackDamage(
    ctx,
    source,
    target,
    base,
    attackTags,
    carrier = null,
    { matchups = true, beforeDefense = false, proposal = true } = {},
)
{
    if (configuredCombat(ctx))
    {
        const receipt = profileDamageReceipt(ctx, source, target, base, carrier, { proposal });
        // Group preparation needs the positive incoming contact before stance and
        // protection math. Live application supplies that defense receipt once.
        return beforeDefense ? receipt.raw : receipt.amount;
    }
    const ratedBase = base
        + (carrier?.skipRatingBonus
            ? 0
            : Ratings.cardRatingBonus(ctx, source, carrier, 'damage', base));
    let dmg = ratedBase * stanceEffectiveness(ctx, source, carrier);
    const school = carrier && carrier.damageSchool;
    if (source && source.kind === 'player' && school)
    {
        dmg += source.damageBySchoolAdd && Number.isFinite(source.damageBySchoolAdd[school])
            ? source.damageBySchoolAdd[school]
            : 0;
    }
    dmg += statuses.getAdd(ctx, source, 'attackDamageAdd');
    dmg *= statuses.getMult(ctx, source, 'damageDealtMult')
        * spellDamageDealtMultiplier(ctx, source, carrier);
    if (target)
    {
        dmg *= statuses.getMult(ctx, target, 'damageTakenMult');
    }
    // Pools only in expanded combat (owner decision, 2026-10-12): no Poise or Ward rating cut. Legacy keeps it.
    if (target && !beforeDefense && ctx.combatExpansionVersion !== 2)
    {
        dmg *= ratingDamageMultiplier(ctx, target, isMagicalAttack(ctx, carrier));
    }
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
    if (target && attackTags && attackTags.length)
    {
        let addPool = 0;
        for (const [id, inst] of Object.entries(target.statuses || {}))
        {
            if (!inst || (inst.meter ? inst.meter.value : inst.stacks) <= 0)
            {
                continue;
            }
            const def = ctx.registries.statuses.get(id);
            const tv = def && def.taggedVulnerability;
            if (!tv || !tv.tags.some((t) => attackTags.includes(t)))
            {
                continue;
            }
            if (tv.stacking === 'multiplicative')
            {
                tagged *= tv.mult;
            }
            else
            {
                addPool += tv.mult - 1;
            }
        }
        if (addPool > 0)
        {
            tagged *= 1 + addPool;
        }
    }
    if (target && school)
    {
        if (!beforeDefense)
        {
            dmg *= schoolResistanceMultiplier(ctx, target, school);
        }
        for (const [id, inst] of Object.entries(target.statuses || {}))
        {
            if (!inst || (inst.meter ? inst.meter.value : inst.stacks) <= 0)
            {
                continue;
            }
            const def = ctx.registries.statuses.get(id);
            if (
                def && def.schoolDamageVulnerability
                && def.schoolDamageVulnerability.school === school
            )
            {
                dmg *= 1 + (inst.stacks || 0) / 100;
            }
        }
    }
    dmg = taggedBonusFloor(dmg, tagged);
    if (proposal && target)
    {
        dmg = proposalHitPlan(ctx, source, target, dmg, carrier || {}).amount;
    }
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
export function attackTagsFor(action, effect, registries)
{
    if (action.card && Array.isArray(action.card.tags))
    {
        return action.card.tags.length || !Array.isArray(effect.tags)
            ? action.card.tags
            : effect.tags;
    }
    const cardId = action.card && action.card.cardId;
    if (cardId && registries && registries.cards && registries.cards.has(cardId))
    {
        const stamped = registries.cards.get(cardId).tags;
        if (Array.isArray(stamped) && stamped.length)
        {
            return stamped;
        }
    }
    return Array.isArray(effect.tags) ? effect.tags : [];
}

// Co-op seats for a crit receipt, so a client can place its callout over a
// player target (whose entity id is the shared 'player'). Solo adds nothing.
function critSeats(ctx, source, target)
{
    return ctx.playerIdForEntity
        ? {
            sourcePlayerId: ctx.playerIdForEntity(source),
            targetPlayerId: ctx.playerIdForEntity(target),
        }
        : {};
}

/**
 * critChance(rules, attributes, tags) → { chance, multiplier } for an attack of
 * these tags (SPEC §13.4o): every matching rule adds base + Σ weight ×
 * attribute / divisor, the sum is capped at the highest matching cap, and the
 * multiplier is the highest matching one. No match is { chance: 0 }.
 */
export function critChance(rules, attributes, tags)
{
    const tagSet = new Set(Array.isArray(tags) ? tags : []);
    const matching = (Array.isArray(rules) ? rules : []).filter((rule) =>
        rule && (rule.tags || []).some((tag) => tagSet.has(tag))
    );
    if (!matching.length)
    {
        return { chance: 0, multiplier: 1 };
    }
    const sum = matching.reduce(
        (total, rule) =>
            total + (rule.base || 0) + Object.entries(rule.weights || {})
                .reduce((n, [id, w]) => n + w * (Number(attributes && attributes[id]) || 0), 0)
                / (rule.divisor || 100),
        0,
    );
    const cap = Math.max(...matching.map((rule) => (Number.isFinite(rule.cap) ? rule.cap : 1)));
    return {
        chance: Math.max(0, Math.min(cap, sum)),
        multiplier: Math.max(...matching.map((rule) => rule.multiplier || 1)),
    };
}

// The roll: only the player's attacks, only with a crit rule that matches, on
// the combatProcs stream (nothing is drawn without a rule, so a run with no
// such feat draws exactly what it always drew).
// The roll is logged as critRolled (owner, 2026-11-01): a d20, `chance` the percentage, `target` the number to meet or beat
// (crit on d20 >= 21 - round(chance% / 5)); `roll`/`rolls` are the dice.
// `info` ({ targetId, cardId }) only labels the event; it never changes the draw.
export function rollCrit(ctx, source, tags, info = {})
{
    if (
        !source || source.kind !== 'player' || !Array.isArray(source.critRules)
        || !source.critRules.length
    )
    {
        return 0;
    }
    const { chance, multiplier } = critChance(source.critRules, ctx.attributes, tags);
    if (!(chance > 0) || !(multiplier > 1))
    {
        return 0;
    }
    const check = rollD20Check(ctx.rng, 'combatProcs', chance * 100);
    const { success } = check;
    ctx.emit?.('critRolled', {
        sourceId: source.id,
        targetId: info.targetId,
        cardId: info.cardId,
        // Seats like critHit: all player entities share 'player', so a co-op log names the roller by seat.
        ...(info.target
            ? critSeats(ctx, source, info.target)
            : ctx.playerIdForEntity
            ? { sourcePlayerId: ctx.playerIdForEntity(source) }
            : {}),
        die: 'd20',
        roll: check.roll,
        rolls: check.rolls,
        target: check.target,
        chance: Math.round(chance * 1e4) / 100,
        multiplier,
        success,
    });
    return success ? multiplier : 0;
}

/**
 * applyAttackDamage(ctx, source, target, base) — full attack resolution:
 * §4.2 math, block absorption first, then HP. Emits damageDealt (+ hpLost if
 * HP was touched), handles deaths and phase checks. Returns final damage.
 */
export function applyAttackDamage(ctx, source, target, base, attackTags, carrier = null)
{
    if (!target?.alive)
    {
        return 0;
    }
    const resolved = carrier || {};
    if (
        resolved.expansionContact?.receipt?.avoided
        || resolved.expansionContact?.receipt?.contactHits?.[resolved.expansionContact.index]
            === false
    )
    {
        return 0;
    }
    const decisionKey = ctx.playerIdForEntity?.(target) || target.id,
        decisions = resolved.proposalTargetDecisions;
    const cached = decisions?.[decisionKey],
        targetPlan = cached || proposalTargetPlan(ctx, source, target, resolved, { resolve: true });
    if (!cached)
    {
        if (decisions)
        {
            decisions[decisionKey] = targetPlan;
        }
        applyProposalPlan(
            ctx,
            { statusChanges: targetPlan.statusChanges },
            source,
            target,
            resolved,
        );
    }
    if (!targetPlan.allowed || targetPlan.avoided)
    {
        ctx.emit('proposalHitAvoided', {
            sourceId: source?.id,
            targetId: target.id,
            perception: !targetPlan.allowed,
        });
        return 0;
    }
    const raw = configuredCombat(ctx)
        ? profileDamageReceipt(ctx, source, target, base, resolved, { proposal: false }).raw
        : computeAttackDamage(ctx, source, target, base, attackTags, resolved, {
            matchups: false,
            beforeDefense: true,
            proposal: false,
        });
    const plan = proposalHitPlan(ctx, source, target, raw, resolved);
    const hp = target.hp, eventStart = ctx.eventLog?.length || 0;
    const amount = plan.healing > 0
        ? 0
        : applyBaseAttackDamage(ctx, source, target, base, attackTags, resolved);
    if (plan.healing > 0)
    {
        applyHeal(ctx, target, plan.healing);
    }
    const contact = (ctx.eventLog || []).slice(eventStart).find(event =>
        event.type === 'damageDealt' && event.targetId === target.id
    );
    if (plan.healing > 0 || raw > 0 && contact && !contact.evaded && !contact.immune)
    {
        applyProposalPlan(ctx, plan, source, target, resolved);
        proposalAfterHit(ctx, source, target, raw, Math.max(0, hp - target.hp), resolved);
    }
    return amount;
}
function applyBaseAttackDamage(ctx, source, target, base, attackTags, carrier = null)
{
    if (!target || !target.alive)
    {
        return 0;
    }
    if (configuredCombat(ctx))
    {
        return applyProfileDamage(ctx, source, target, base, carrier);
    }
    if (ctx.combatExpansionVersion === 2)
    {
        return applyExpandedDamage(ctx, source, target, base, attackTags, carrier);
    }
    const targetStatusesBefore = structuredClone(target.statuses || {});
    const computed = computeAttackDamage(ctx, source, target, base, attackTags, carrier, {
        matchups: false,
    });
    // A critical hit multiplies the finished blow, before Block takes its share.
    const critical = carrier && carrier.critMultiplier > 1
        ? Math.floor(computed * carrier.critMultiplier)
        : computed;
    if (critical > computed)
    {
        ctx.emit('critHit', {
            sourceId: source?.id,
            targetId: target.id,
            ...critSeats(ctx, source, target),
            multiplier: carrier.critMultiplier,
            amount: critical,
        });
    }
    const tactical = Matchups.prepareMatchupHit(ctx, source, target, carrier, critical);
    const dmg = tactical.amount;
    const blockBefore = target.block;
    const blocked = Math.min(target.block, Math.max(0, dmg - tactical.guardBypass));
    target.block -= blocked;
    reconcileWardBlock(target);
    const hpLoss = dmg - blocked;
    const hpBefore = target.hp;
    if (hpLoss > 0)
    {
        target.hp -= hpLoss;
    }
    creditKnowledgeImpact(ctx, target, dmg, tactical.smash && dmg > critical);
    ctx.emit('damageDealt', {
        ...(ctx.playerIdForEntity
            ? {
                sourcePlayerId: ctx.playerIdForEntity(source),
                targetPlayerId: ctx.playerIdForEntity(target),
            }
            : {}),
        sourceId: source ? source.id : null,
        targetId: target.id,
        amount: dmg,
        blocked,
        hpRemoved: Math.max(0, Math.min(hpLoss, hpBefore)), // the HP the hit actually took: a killing blow is not charged for its overkill
        // The card that landed it, for the readers that pay by the piece that lent
        // it (engine/skillXp.js): which hand, which piece. Absent when no card did.
        ...(carrier && carrier.instanceId
            ? {
                cardInstanceId: carrier.instanceId,
                sourceHand: carrier.sourceHand,
                grantedBy: carrier.grantedBy,
            }
            : {}),
        blockRemaining: target.block,
        ...wardBlockReceipt(target),
        isAttack: true,
    });
    // Block going from above zero to zero by this hit is a break. A Smash that does it also reports
    // GUARD BREAK (combatGuardBroken); this blockBroken is marked smash, and fx.js shows GUARD BREAK alone.
    if (blockBefore > 0 && !(target.block > 0))
    {
        ctx.emit('blockBroken', {
            targetId: target.id,
            sourceId: source?.id,
            ...seatOf(ctx, target),
            ...(Matchups.isSmashGuardBreak(tactical, target) ? { smash: true } : {}),
        });
    }
    if (hpLoss > 0)
    {
        ctx.emit('hpLost', {
            ...seatOf(ctx, target),
            targetId: target.id,
            amount: hpLoss,
            cause: 'attack',
        });
        if (!usesSingleBreakMeter(ctx) && !carrier?.combatReaction)
        {
            applyArcaneExposure(ctx, source, target, carrier);
        }
    }
    afterHpChange(ctx, target, {
        targetStatusesBefore,
        sourceId: source?.id,
        ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source) } : {}),
    });
    Matchups.completeMatchupHit(ctx, source, target, carrier, tactical, {
        blocked,
        hpLoss,
        applySmashBreakPoise: amount =>
            dealPoiseDamage(ctx, target, amount, { knowledgeMatchup: true, carrier, source }),
    });
    for (
        const effect of Matchups.matchupRiderEffects(ctx, source, target, carrier, {
            amount: dmg,
            hpLoss,
        })
    )
    {
        ctx.enqueue({
            effect,
            source,
            owner: source,
            target,
            card: { ...carrier, combatReaction: true },
            meta: { combatDamageRider: true },
        });
    }
    return dmg;
}

// One stagger per target per round (stances.staggerLimitPerTargetPerRound), whether a Poise break or an
// advantage interrupt earns it. Records the stagger and returns true while the round's limit is not used up.
// A Poise break (owner D13: repeat breaks stack Vulnerable) always staggers but still counts against the round.
function claimStagger(ctx, target)
{
    const limit = configuredModule(ctx, 'stances')?.staggerLimitPerTargetPerRound ?? 1;
    const ledger = ctx.gameProfileInterrupts ||= {};
    const key = `${ctx.turn}:${target.id}`;
    if ((ledger[key] || 0) >= limit)
    {
        return false;
    }
    ledger[key] = (ledger[key] || 0) + 1;
    return true;
}

// A Poise break (owner D13): the owner is Staggered. An enemy's break counts against the round's stagger limit.
function fixCorePoiseBreak(ctx, source, target, carrier = null)
{
    // `poiseBreak` marks a Core break that staggers, for the break haptic (fx.enemyPoiseBroken) and the log; Core breaks interrupt
    // nothing. A break the target's Impact protection refuses carries `poiseBreak: false`: the pool broke, nobody was staggered.
    const staggers = !(target.kind === 'enemy' && staggerRefused(ctx, target));
    ctx.emit('poiseBroken', {
        targetId: target.id,
        targetKind: target.kind,
        sourceId: source?.id,
        poiseBreak: staggers,
        ...seatOf(ctx, target),
    });
    if (target.kind === 'enemy')
    {
        claimStagger(ctx, target);
        staggerEnemy(ctx, target, { cause: 'poiseBreak' });
    }
    else
    {
        fixCoreStagger(ctx, target, { cause: 'poiseBreak' });
    }
    OnPoiseBreak(ctx, source, target, ctx.elementHit); // element identity (W25): Burn, Shock, Freeze, Smite
    // Owner, 2026-11-18: Poise at 0 breaks Ward: every stack goes, and the maximum Poise it gave goes with it (removeStatus re-syncs the pool).
    if (FixCoreWardBreaksAtZeroPoise(ctx) && target.statuses?.ward?.stacks > 0)
    {
        statuses.removeStatus(ctx, target, 'ward', { reason: 'poiseBroken' });
    }
    GearBreakRiders(ctx, source, target, carrier);
}

// Owner, 2026-11-19: gear riders that read the break (a Hammer Smash sends the target back with a Retreat stack only when the hit breaks its Poise).
// Run once per break, through the same plan queue the other hit riders use; the unconditional riders ran with the hit.
function GearBreakRiders(ctx, source, target, carrier)
{
    const rules = GearProps(source)?.hitRules;
    if (!rules || !carrier || target.kind !== 'enemy' || !target.alive)
    {
        return;
    }
    const riders = GearHitRiders(rules, carrier, target, {
        ...GearState(ctx, source),
        poiseBreak: true,
    });
    const ids = {
        sourceId: ctx.playerIdForEntity?.(source) || source.id,
        targetId: ctx.playerIdForEntity?.(target) || target.id,
    };
    const effects = [
        ...riders.applies.map(b => ({
            ...ids,
            op: 'applyStatus',
            status: b.status,
            stacks: b.stacks,
        })),
        ...riders.pushes.map(b => ({
            ...ids,
            op: 'moveEngagement',
            target: 'enemy',
            bands: b.bands,
        })),
        ...riders.removes.map(b => ({
            ...ids,
            op: 'removeStatus',
            target: 'enemy',
            status: b.status,
            amount: b.stacks,
        })),
    ];
    if (effects.length)
    {
        applyProposalPlan(ctx, { effects }, source, target, carrier);
    }
}

/**
 * Extra Poise damage a card or trigger carries (Smash pressure, a Poise rider) under FixCore: whole numbers,
 * never more than the pool holds; emptying it breaks Poise. Poise absorbed by a hit is spent in the hit itself.
 */
export function drainFixCorePoise(ctx, source, target, amount, carrier = null, blockAtHit = 0)
{
    const poise = target?.persistentPoise;
    // Owner, 2026-11-18: a player's spell takes `effects.spellPoiseDamageMultiplier` times the Poise damage it deals an enemy (combatDamagePreview.js reads the same factor).
    const mult = FixCoreWeaponPoiseRules(ctx)
        ? 1
        : SpellPoiseMultiplier(configuredModule(ctx, 'effects'), source, target, carrier);
    const n = Math.max(0, Math.floor(amount * mult));
    if (!target?.alive || !(n > 0) || !(poise?.value > 0))
    {
        return 0;
    }
    // Owner, 2026-11-17 (theme B): the Poise rider of a physical hit cannot take a Defend-stance target holding Block below the floor either.
    // Poise damage with no card of its own (a relic's or a trigger's, the Forsaken Medallion) is physical and keeps the floor too (owner decision, 2026-11-17).
    // The floor reads the Block held when the hit arrived (the rider follows the hit that may have spent it): SPEC, Owner decisions of 2026-11-17.
    const keep = Math.min(
        poise.value,
        DefendPoiseFloor(
            ctx,
            target,
            carrier,
            HeldStance(target),
            Math.max(target.block || 0, blockAtHit || 0),
        ),
    );
    const spent = Math.min(poise.value - keep, n);
    if (!(spent > 0))
    {
        return 0;
    }
    poise.value -= spent;
    ctx.emit('persistentPoiseChanged', {
        targetId: target.id,
        spent,
        value: poise.value,
        max: poise.max,
        source: 'poiseDamage',
        ...seatOf(ctx, target),
    });
    if (poise.value === 0 && target.hp > 0)
    {
        fixCorePoiseBreak(ctx, source, target, carrier);
    }
    return spent;
}

// Owner, 2026-10-31 (SPEC 5.3): the non-damage weakness effects of a landed hit. `damage` was in the receipt; here the hit also
// costs the weak enemy Mana or Stamina, or may stagger it (one stagger per target per round, as every other source).
function applyWeaknessEffects(ctx, source, target, receipt)
{
    if (
        !weaknessesActive(ctx) || receipt.evaded || target.kind !== 'enemy'
        || !receipt.weaknesses?.length
    )
    {
        return;
    }
    const tell = row =>
        ctx.emit('weaknessTriggered', {
            sourceId: source?.id || null,
            targetId: target.id,
            to: row.to,
            effect: row.effect,
            amount: row.amount,
            ...seatOf(ctx, target),
        });
    for (const row of receipt.weaknesses)
    {
        if (!target.alive)
        {
            break;
        }
        if (row.effect === 'damage')
        {
            if (receipt.amount > 0)
            {
                tell(row);
            }
        }
        else if (row.effect === WEAKNESS_MANA)
        {
            const lost = Math.min(Math.max(0, target.mana || 0), row.amount);
            if (lost > 0)
            {
                target.mana -= lost;
                ctx.emit('manaLost', { targetId: target.id, amount: lost, source: 'weakness' });
                tell(row);
            }
        }
        else if (row.effect === WEAKNESS_STAMINA)
        {
            target.pendingStaminaLoss = (target.pendingStaminaLoss || 0) + row.amount;
            tell(row);
        }
        else if (
            row.effect === 'stagger' && row.amount > 0
            && rollD20Check(ctx.rng, 'combatProcs', row.amount).success && claimStagger(ctx, target)
            && staggerEnemy(ctx, target, { cause: 'weakness' })
        )
        {
            tell(row);
        }
    }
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
        [Boolean(receipt.wardRouted), 'wardRouted', true],
        [Boolean(receipt.wardBlockFirst), 'wardBlockFirst', true],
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

// One receipt evaluator drives configured live damage and detached previews.
function applyProfileDamage(ctx, source, target, base, carrier)
{
    // A reflected hit is sent back, not thrown: it needs no hit roll (SPEC §17, Reflect).
    if (
        fixCoreEnabled(ctx) && !carrier?.expansionContact && !carrier?.reflectedHit
        && resolveAttackHit(ctx, source, target, carrier)?.hit === false
    )
    {
        return 0;
    }
    if (carrier?.onLandedContact?.() === false)
    {
        return 0; // lightning: Bedrock and the Shocked contest only on a landed hit (SPEC 4.7)
    }
    // The Block the target holds as this hit arrives, kept per hit on the action's receipt for the Poise riders that follow (the preview's
    // previewBlockAtHit), whatever the contact policy: one receipt can carry every hit of a whole-action play.
    if (carrier?.expansionContact?.receipt)
    {
        carrier.expansionContact.receipt.blockBefore = Math.max(0, target.block || 0);
    }
    const chance = profileDamageReceipt(ctx, source, target, base, carrier);
    // A Counter with advantage over this hit adds Block before the hit is absorbed (SPEC §17).
    // Automatic returns share the owner-cycle limit. A newly paid per-contact
    // response carries its exact preparation serial and earns its own Block.
    const counterBlock = fixCoreEnabled(ctx) && carrier?.expansionContact
            && (!counterReturnSpent(target)
                || paidCounterContact(ctx, carrier, carrier.expansionContact.receipt?.counter))
        ? counterBlockBonus(
            ctx,
            carrier.expansionContact.receipt,
            carrier.expansionContact.index,
            chance.damageReceipt?.hits?.[0]?.incoming,
        )
        : 0;
    if (counterBlock > 0)
    {
        // The same blockCap (Unbreakable) clamp gainBlock applies.
        const gained = Matchups.CounterBlockGrant(ctx, target, counterBlock);
        target.block = (target.block || 0) + gained;
        if (gained > 0)
        {
            ctx.emit('blockGained', {
                targetId: target.id,
                amount: gained,
                total: target.block,
                source: 'counter',
                ...seatOf(ctx, target),
            });
        }
    }
    const receipt = profileDamageReceipt(ctx, source, target, base, carrier, {
        roll: !fixCoreEnabled(ctx) && chance.hitChance < 1
            ? ctx.rng.float(configuredModule(ctx, 'stances')?.accuracyStream || 'combatAvoidance')
            : null,
    });
    const tactical = carrier?.expansionContact?.receipt;
    if (tactical)
    {
        // Replace the planned estimate with the executed receipt. No second defense
        // pass or legacy avoidance roll may change the configured contact.
        const index = carrier.expansionContact.index;
        tactical.amount += receipt.amount - (tactical.amounts[index] || 0);
        tactical.amounts[index] = receipt.amount;
        // The Counter return reads the damage before Block and Poise took anything (SPEC §17).
        (tactical.incomings ||= [])[index] = receipt.damageReceipt?.hits?.[0]?.incoming
            ?? receipt.amount;
        Matchups.recordTacticalContact(tactical, {
            hpLoss: receipt.hpLoss,
            blocked: receipt.blocked,
        });
        if (receipt.evaded)
        {
            tactical.avoided = true;
        }
    }
    const before = target.block || 0;
    let poiseBefore = 0;
    let wardBefore = 0, wardAfter = 0;
    target.block = receipt.blockRemaining;
    if (target.earthBlock)
    {
        target.earthBlock = Math.min(target.earthBlock, target.block);
    }
    if (fixCoreEnabled(ctx))
    {
        if (receipt.wardHpAbsorbed > 0)
        {
            wardBefore = EffectiveWardHp(ctx, target);
            wardAfter = Math.max(0, wardBefore - receipt.wardHpAbsorbed);
            if (wardAfter > 0)
            {
                target.wardHp = wardAfter;
                const per = FixCoreWardHpPerStack(ctx);
                if (per > 0 && target.statuses?.ward)
                {
                    target.statuses.ward.stacks = Math.ceil(wardAfter / per);
                }
            }
            else
            {
                delete target.wardHp;
                if (target.statuses?.ward)
                {
                    statuses.removeStatus(ctx, target, 'ward', { reason: 'depleted' });
                }
            }
        }
        if (!receipt.wardHpBuffer && target.persistentWard)
        {
            target.persistentWard.value = Math.max(
                0,
                target.persistentWard.value - receipt.wardMitigated,
            );
        }
        if (target.persistentPoise)
        {
            poiseBefore = target.persistentPoise.value;
            target.persistentPoise.value = Math.max(
                0,
                target.persistentPoise.value - ReceiptPoiseLoss(receipt),
            );
        }
    }
    const hpBefore = target.hp;
    target.hp -= receipt.hpLoss;
    // Stone Skin spent against the Pierce this hit carried (the quote spends nothing; the landed hit does).
    const skinStatus = receipt.skinSpent > 0
        ? fixCorePierceRules(fixCoreRules(ctx, target)).skinStatus
        : null;
    if (skinStatus)
    {
        statuses.removeStatus(ctx, target, skinStatus, {
            amount: receipt.skinSpent,
            reason: 'consumed',
        });
    }
    const damageEvent = buildDamageDealtEvent(source, target, receipt, carrier, hpBefore);
    ctx.emit('damageDealt', damageEvent);
    if (wardBefore > 0 && wardAfter === 0)
    {
        ctx.emit('wardBroken', {
            targetId: target.id,
            targetKind: target.kind,
            sourceId: source?.id,
            ...seatOf(ctx, target),
        });
    }
    if (before > 0 && target.block === 0)
    {
        ctx.emit('blockBroken', { sourceId: source?.id, targetId: target.id });
    }
    if (receipt.hpLoss > 0)
    {
        ctx.emit('hpLost', { targetId: target.id, amount: receipt.hpLoss, cause: 'attack' });
    }
    ApplyElementReceipt(ctx, source, target, receipt, carrier); // element identity (W25): what a landed hit of its element does
    if (!receipt.evaded)
    {
        Matchups.BreakStanceOnHit(ctx, source, target, carrier, {
            blockBefore: before,
            incoming: receipt.raw,
        });
    }
    // Poise taken from above zero to zero is a break: the owner takes the Staggered stance (D13).
    const poiseBroke = fixCoreEnabled(ctx) && poiseBefore > 0 && target.persistentPoise?.value === 0
        && target.alive && target.hp > 0;
    if (poiseBroke)
    {
        fixCorePoiseBreak(ctx, source, target, carrier);
    }
    // One break is one stagger: a hit that already broke Poise has staggered the target.
    if (receipt.interrupted && !poiseBroke && target.kind === 'enemy' && target.alive)
    {
        if (claimStagger(ctx, target))
        {
            staggerEnemy(ctx, target);
        }
    }
    applyWeaknessEffects(ctx, source, target, receipt);
    afterHpChange(ctx, target, { sourceId: source?.id });
    ThornsReturn(ctx, source, target, carrier, receipt);
    if (receipt.reflect)
    {
        reflectBack(ctx, source, target, carrier, receipt.reflect);
    }
    if (receipt.hpLoss > 0 && fixCoreEnabled(ctx))
    {
        stanceCounterBack(ctx, source, target, carrier, receipt);
    }
    delete ctx.elementHit;
    return receipt.amount;
}

/**
 * Thorns (owner, 2026-11-18): an attacker that lands a hit on a holder takes damage equal to the holder's Thorns stacks (a status row's `thorns.perStack` per stack).
 * Constant, no decay. A row with `onBlockOnly` (Fire Thorns, the Lantern) answers only a hit that met Block. The return is plain HP loss, never an attack, so it
 * cannot trigger Thorns, Reflect or a Counter; a reflected, countered or reactive hit is not an attacker landing a hit.
 */
export function ThornsDamage(ctx, source, target, carrier, receipt)
{
    if (
        !source?.alive || !target || source === target || source.kind === target.kind
        || receipt?.evaded || carrier?.reflectedHit || carrier?.counterReturnAttack
        || carrier?.proposalReactive
    )
    {
        return 0;
    }
    let total = 0;
    for (const [id, inst] of Object.entries(target.statuses || {}))
    {
        const row = inst?.stacks > 0 ? ctx.registries?.statuses?.get(id)?.thorns : null;
        if (!row || (row.onBlockOnly && !(receipt.blocked > 0)))
        {
            continue;
        }
        let amount = row.perStack * inst.stacks;
        if (row.element)
        {
            const resist = Math.max(0, source.damageResistPercent?.[row.element] || 0);
            amount = Math.max(0, Math.ceil(amount * (1 - resist / 100))); // a floor of 0 damage, no ceiling on resistance
        }
        total += amount;
    }
    return total;
}
export function ThornsReturn(ctx, source, target, carrier, receipt)
{
    const total = ThornsDamage(ctx, source, target, carrier, receipt);
    if (total > 0)
    {
        ctx.emit('thornsReturned', { sourceId: target.id, targetId: source.id, amount: total });
        applyLoseHp(ctx, source, total, 'thorns', { sourceId: target.id });
    }
    return total;
}

// Owner, 2026-11-14 (Wave 2.5): a unit in Counter stance returned 25% of the HP a hit cost it; the shipped data dropped that return on 2026-11-15 (batch 5), so only a fight saved with `hpReturnFraction` still runs it.
// It travels as the same flagged return hit Reflect sends, so it needs no hit roll and can neither reflect, counter nor return again.
function stanceCounterBack(ctx, source, target, carrier, receipt)
{
    const amount = CounterReturnAmount(ctx, receipt.defenseStance, receipt.hpLoss, carrier);
    if (!(amount > 0) || !source?.alive || source === target || source.kind === target.kind)
    {
        return;
    }
    ctx.emit('stanceCounterReturn', {
        sourceId: target.id,
        targetId: source.id,
        amount,
        original: receipt.hpLoss,
        ...seatOf(ctx, target),
    });
    const profile = { ...carrier?.combatProfile, maneuver: 'counter', counterReturnAttack: true };
    applyProfileDamage(ctx, target, source, amount, {
        combatReaction: true,
        reflectedHit: true,
        counterReturnAttack: true,
        skipRatingBonus: true,
        proposalReactive: true,
        damageSchool: carrier?.damageSchool,
        combatProfile: profile,
        tags: carrier?.tags,
        combatRiderTargets: [],
        ...(Number.isFinite(carrier?.magicShare) ? { magicShare: carrier.magicShare } : {}),
        ...(carrier?.physicalDamageType ? { physicalDamageType: carrier.physicalDamageType } : {}),
    });
}

// The side a Sweep's splash can reach: the primary target's own side (every living enemy, or every living player seat).
function splashSide(ctx, primary)
{
    if (primary?.kind === 'enemy')
    {
        return livingEnemies(ctx);
    }
    return ctx.players
        ? [...ctx.players.values()].map(row => row.entity)
        : [ctx.player].filter(Boolean);
}

// Reflect (owner 2026-10-31, SPEC §17): the landed hit sends floor(original incoming x min(cap, stacks x returnPerStack)) back as the
// same damage type and costs the reflector one stack. The return is flagged so it can neither reflect nor counter again.
function reflectBack(ctx, source, target, carrier, reflect)
{
    // The holder's own survival is irrelevant: a landed eligible hit always spends the stack and sends its share back (SPEC §17).
    if (!source?.alive || source === target)
    {
        return;
    }
    const amount = reflectReturned(reflect.original, reflect.stacks);
    const left = (spendReflectStacks(ctx, target, 1), target.reflectStacks || 0);
    ctx.emit('reflectTriggered', {
        sourceId: target.id,
        targetId: source.id,
        amount,
        stacks: reflect.stacks,
        stacksLeft: left,
        original: reflect.original,
        ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(target) } : {}),
    });
    if (amount <= 0)
    {
        return;
    }
    const profile = { ...carrier?.combatProfile, maneuver: 'counter', counterReturnAttack: true };
    applyProfileDamage(ctx, target, source, amount, {
        combatReaction: true,
        reflectedHit: true,
        counterReturnAttack: true,
        skipRatingBonus: true,
        proposalReactive: true,
        damageSchool: carrier?.damageSchool,
        combatProfile: profile,
        tags: carrier?.tags,
        combatRiderTargets: [],
        // The incoming hit's damage-routing overrides ride along so the return keeps its physical/magical split (SPEC §17).
        ...(Number.isFinite(carrier?.magicShare) ? { magicShare: carrier.magicShare } : {}),
        ...(carrier?.physicalDamageType ? { physicalDamageType: carrier.physicalDamageType } : {}),
        ...(carrier?.attack ? { attack: carrier.attack } : {}),
    });
}

/**
 * Barrier (SPEC 4.1a) is a stacked status: each stack is +5 maximum and current Poise, and one stack is lost per
 * turn. The `gainBarrier` opcode, a stance's entry protection and an enemy move's `barrier` all add `base`
 * stacks, one per point (owner, 2026-11-01); a stack count is not scaled by ratings.
 */
export function gainBarrier(ctx, entity, base, card = null)
{
    if (!entity?.alive)
    {
        return 0;
    }
    return gainBarrierAmount(ctx, entity, Math.max(0, Math.floor(base)), card);
}

function gainBarrierAmount(ctx, entity, amount, card = null)
{
    if (!(amount > 0))
    {
        return 0;
    }
    statuses.applyStatus(ctx, entity, 'barrier', amount, null);
    ctx.emit('barrierGained', {
        targetId: entity.id,
        amount,
        total: entity.statuses.barrier?.stacks || 0,
        ...(card?.logSource ? { source: card.logSource } : {}),
        ...seatOf(ctx, entity),
    });
    return amount;
}

// A spell's Ward share (the `block` opcode's split) refills the Ward pool; what is past a full pool becomes Barrier stacks, one per point.
function refillWardShare(ctx, entity, amount, card = null)
{
    if (entity.persistentWard && ctx.combatExpansionVersion === 2)
    {
        syncWardMaximum(ctx, entity);
        const granted = Control.restorePersistentWard(ctx, entity, amount, {
            source: 'card',
            modifierPercent: 0,
        });
        return (granted.restored || 0) + (granted.missingRecovered || 0) + (granted.barrier || 0);
    }
    return gainBarrierAmount(ctx, entity, amount, card);
}

/**
 * The Ward maximum follows the live Ward rating (a power or status that raises
 * Ward raises it). A rise adds the same amount to current Ward; a fall clamps.
 */
export function restoreExpandedWard(ctx, entity, nominal, options = {})
{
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
export function contactMagicShare(ctx, profile)
{
    return FightMagicShare(ctx, profile);
}

// The part a contact's rating bonus lands in: a spell's Power ('pr') is magic, a weapon's Attack ('ar') physical.
// Another rating, or none, is untyped and joins the card's primary part.
export function ratingBonusPart(ctx, carrier)
{
    if (carrier?.ratingId === 'pr')
    {
        return 'magic';
    }
    if (carrier?.ratingId === 'ar')
    {
        return 'physical';
    }
    if (carrier?.ratingId)
    {
        return null;
    }
    return isMagicalAttack(ctx, carrier) ? 'magic' : 'physical';
}

// The damage a carrier's rating adds on top of its card damage: the same figure computeAttackDamage adds to the base.
export function cardRatingDamage(ctx, source, carrier, base)
{
    if (carrier?.skipRatingBonus)
    {
        return 0;
    }
    return Math.max(
        0,
        Math.floor(Ratings.cardRatingBonus(ctx, source, carrier, 'damage', base) || 0),
    );
}

/**
 * silencedForceContacts(ctx, target, profiles) → per contact, whether it is a Force HIT the
 * target's Silenced stacks make it immune to (expanded combat, owner 2026-10-13). Decided once,
 * up front, for the whole action: each Force hit, in order, claims one stack and is negated
 * whole; once the stacks run out, later hits land. A non-damage contact claims none: every
 * Force effect spends its stack when it resolves (spendSilencedForEffect), and that spend never
 * un-immunes a hit already decided.
 */
export function silencedForceContacts(ctx, target, profiles)
{
    let left = ctx.combatExpansionVersion === 2 ? silencedStacks(target) : 0;
    return profiles.map(profile =>
    {
        if (profile?.effect || !(left > 0) || !isForceHit(profile))
        {
            return false;
        }
        left -= 1;
        return true;
    });
}

// Ops that, written without a target, act on their owner (hand, piles, Stamina, stance).
const OWNER_OPS = new Set([
    'draw',
    'discard',
    'exhaust',
    'addCard',
    'gainEnergy',
    'retain',
    'grantCardCharge',
    'shuffleDiscardIntoDraw',
    'enterStance',
    'grantRollMode',
]);

// Any effect of a Force card other than its damage hits spends one Silenced stack of each
// creature it resolves onto, per application (owner, 2026-10-13): a status, push, Ward strip,
// draw (its owner) or any other op. A random target is not re-rolled here, so a randomEnemy
// effect spends nothing.
function spendSilencedForEffect(ctx, action, eff)
{
    if (
        ctx.combatExpansionVersion !== 2 || !action.card || action.meta?.stanceEntry
        || action.meta?.stanceRestore
        || ['damage', 'completeCombatAction'].includes(eff.op) || eff.target === 'randomEnemy'
    )
    {
        return;
    }
    if (!isForceHit(action.card.combatProfile || combatProfileFor(action.card)))
    {
        return;
    }
    const targets = eff.target === undefined && OWNER_OPS.has(eff.op)
        ? [action.owner || action.source].filter(Boolean)
        : resolveTargets(ctx, action, eff.target);
    for (const target of targets)
    {
        if (
            action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(target) || target.id]
                ?.receipt?.avoided
        )
        {
            continue;
        }
        spendSilencedStack(ctx, target);
    }
}

/** Spend one Silenced stack for a Force contact; the log shows it as consumed. */
export function spendSilencedStack(ctx, target)
{
    if (silencedStacks(target) > 0)
    {
        statuses.removeStatus(ctx, target, 'silenced', { amount: 1, reason: 'consumed' });
    }
}

export function prepareExpandedDefense(ctx, target, receipt, carrier)
{
    if (configuredCombat(ctx))
    {
        return;
    }
    if (receipt.defendedAmounts)
    {
        return;
    }
    // Force hits that meet a Silenced target's stacks: their Force (Arcane) part is negated before any defence.
    receipt.silencedImmune = silencedForceContacts(ctx, target, receipt.profiles);
    const hits = receipt.amounts.map((amount, index) =>
    {
        const profile = receipt.profiles[index];
        const share = contactMagicShare(ctx, profile);
        const split = share > 0 && share < 1;
        // The split is the card's own damage (profile.splitBase, defaulting to the whole hit for a caller without one). Combat-time bonuses join after it.
        const primary = share >= 1
            ? 'magic'
            : share <= 0
            ? 'physical'
            : profile.camp === 'spell'
            ? 'magic'
            : 'physical';
        const parts = splitContactParts({
            amount,
            base: profile.splitBase ?? amount,
            ratingBonus: profile.ratingBonus || 0,
            ratingPart: profile.ratingPart ?? null,
            share,
            primary,
        });
        const legacy = canonicalDamageType(profile.damageType) || 'blunt';
        // A weapon's authored physical type types the physical part whether or not the hit splits.
        const physical = profile.physicalDamageType || legacy;
        const types = split
            ? splitDamageTypesOf(profile)
            : { magic: magicDamageTypeOf(profile) || legacy, physical };
        // A hit that lists its damage components keeps them: each part spreads over its own component types by weight.
        const components = componentPartsOf(profile);
        return {
            amount,
            split,
            magic: parts.magic,
            physical: parts.physical,
            types,
            typeWeights: {
                magic: components?.magic.length
                    ? components.magic
                    : [{ type: types.magic, weight: 1 }],
                physical: components?.physical.length
                    ? components.physical
                    : [{ type: types.physical, weight: 1 }],
            },
        };
    });
    // Typed defence, once per (camp, type) group of parts.
    const parts = [];
    const pushTyped = (index, magic, amount, weights) =>
    {
        if (!(amount > 0))
        {
            return;
        }
        const live = weights.filter(row => row.weight > 0);
        const rows = live.length ? live : [{ type: weights[0].type, weight: 1 }];
        allocateInteger(amount, rows.map(row => row.weight)).forEach((share, i) =>
        {
            if (share > 0)
            {
                parts.push({
                    index,
                    magic,
                    camp: magic ? 'spell' : 'physical',
                    type: rows[i].type,
                    amount: share,
                });
            }
        });
    };
    hits.forEach((hit, index) =>
    {
        pushTyped(index, true, hit.magic, hit.typeWeights.magic);
        pushTyped(index, false, hit.physical, hit.typeWeights.physical);
    });
    // A Silenced creature is immune to Force (owner, 2026-10-13): only a Force hit's Arcane parts are
    // negated; its other parts (Blunt and the rest) go on through Block, Poise and HP. A hit that is all
    // Arcane is negated whole.
    // A Force-school hit with no component list is Force whole (owner, 2026-11-18: Force is physical, so its parts are Blunt, not Arcane): every part is negated.
    const wholeForce = receipt.profiles.map(profile =>
        ForceRules(ctx).magicShare === 0 && schoolOf(profile) === 'force'
        && !componentPartsOf(profile)
    );
    receipt.forceImmuneAmounts = hits.map(() => 0);
    for (let p = parts.length - 1; p >= 0; p--)
    {
        if (
            !receipt.silencedImmune[parts[p].index]
            || (parts[p].type !== 'arcane' && !wholeForce[parts[p].index])
        )
        {
            continue;
        }
        receipt.forceImmuneAmounts[parts[p].index] += parts[p].amount;
        parts.splice(p, 1);
    }
    receipt.forceImmuneWhole = hits.map((hit, index) =>
        receipt.silencedImmune[index] && !parts.some(part => part.index === index)
    );
    const groups = new Map();
    parts.forEach((part, p) =>
    {
        const key = `${part.camp}:${part.type}`;
        if (!groups.has(key))
        {
            groups.set(key, []);
        }
        groups.get(key).push(p);
    });
    const typed = parts.map(() => 0);
    for (const [key, members] of groups)
    {
        const [camp, type] = key.split(':');
        const total = members.reduce((sum, p) => sum + parts[p].amount, 0);
        let amount;
        // Pools only: no Poise or Ward rating cut. Only school resistance shapes a typed part before Block and Poise.
        amount = Math.max(
            0,
            Math.floor(total * schoolResistanceMultiplier(ctx, target, carrier?.damageSchool)),
        );
        amount = typedDefenseAmount(target, type, amount);
        const shares = total > 0
            ? allocateInteger(amount, members.map(p => parts[p].amount))
            : members.map(() => 0);
        members.forEach((p, i) =>
        {
            typed[p] = shares[i];
        });
    }
    const magicTyped = hits.map(() => 0), physicalTyped = hits.map(() => 0);
    parts.forEach((part, p) =>
    {
        if (part.magic)
        {
            magicTyped[part.index] += typed[p];
        }
        else
        {
            physicalTyped[part.index] += typed[p];
        }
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
    hits.forEach((hit, index) =>
    {
        const pool = physicalTyped[index];
        const bypass = Math.min(pool + magicTyped[index], bypassLeft);
        bypassLeft -= bypass;
        const physicalBypass = Math.min(pool, bypass);
        physicalBypassed[index] = physicalBypass;
        bypassSpent[index] = bypass;
        const blocked = Math.min(blockLeft, Math.max(0, pool - physicalBypass));
        blockLeft -= blocked;
        residual[index] = pool - blocked;
        magicBlocked[index] = Math.min(
            blockLeft,
            Math.max(0, magicTyped[index] - (bypass - physicalBypass)),
        );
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
    const legacyWard = legacyWardTotal > 0
        ? allocateInteger(Math.min(wardBudget, legacyWardTotal), afterBarrier)
        : afterBarrier.map(() => 0);
    const magicLeft = hits.map(() => 0),
        wardSpent = hits.map(() => 0),
        wardReduced = hits.map(() => 0);
    const protectionSources = hits.map(() => []);
    magicHits.forEach((index, j) =>
    {
        const after = afterBarrier[j];
        if (fixCoreEnabled(ctx))
        {
            const shadow = {
                ...target,
                persistentWard: { ...target.persistentWard, value: wardBudget },
            };
            const protection = protectionReceipt(ctx, shadow, 'magical', after);
            magicLeft[index] = protection.amount;
            wardReduced[index] = protection.reduced;
            wardSpent[index] = Math.min(wardBudget, protection.reduced);
            protectionSources[index].push(...protection.sources);
        }
        else
        {
            const share = legacyWard[j];
            magicLeft[index] = !hits[index].split && after > 0 && share > 0
                ? Math.max(1, after - share)
                : after - share;
            wardSpent[index] = wardReduced[index] = after - magicLeft[index];
        }
        wardBudget -= wardSpent[index];
    });
    // A split hit that would cost no HP while Ward absorbed some of it lets 1 through from Ward.
    hits.forEach((hit, index) =>
    {
        if (
            !fixCoreEnabled(ctx) && residual[index] === 0 && magicLeft[index] === 0
            && wardSpent[index] > 0
        )
        {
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
    hits.forEach((hit, index) =>
    {
        const poiseIn = residual[index] + (poiseMeetsMagic ? magicLeft[index] : 0);
        if (poiseIn > 0 && poiseLeft > 0)
        {
            if (fixCoreEnabled(ctx))
            {
                const shadow = {
                    ...target,
                    persistentPoise: { ...target.persistentPoise, value: poiseLeft },
                };
                const protection = protectionReceipt(ctx, shadow, 'physical', poiseIn);
                poiseAbsorbed[index] = protection.reduced;
                protectionSources[index].push(...protection.sources);
            }
            else
            {
                poiseAbsorbed[index] = residual[index] - Math.max(1, residual[index] - poiseLeft);
            }
            poiseLeft = Math.max(0, poiseLeft - poiseAbsorbed[index]);
        }
    });
    // What each contact costs HP once Block and Poise have done their part: the figure a preview shows.
    receipt.hpAmounts = hits.map((hit, index) =>
        residual[index] - poiseAbsorbed[index] + magicLeft[index]
    );
    receipt.defendedAmounts = hits.map((hit, index) => physicalTyped[index] + magicLeft[index]);
    receipt.barrierSpentAmounts = barrierSpent;
    receipt.wardSpentAmounts = wardSpent;
    receipt.wardReducedAmounts = wardReduced;
    receipt.poiseReducedAmounts = poiseAbsorbed;
    receipt.damageReceipt = damageReceipt(
        target.id,
        hits.map((hit, index) => ({
            incoming: hit.amount,
            physical: physicalTyped[index],
            magical: magicTyped[index],
            blocked: physicalTyped[index] - residual[index] + magicBlocked[index],
            wardReduced: wardReduced[index],
            poiseReduced: poiseAbsorbed[index],
            hpLoss: receipt.hpAmounts[index],
            sources: [
                {
                    id: 'incoming',
                    label: 'Offensive damage',
                    amount: hit.amount,
                    stage: 'offense',
                    operation: 'set',
                },
                ...protectionSources[index],
                {
                    id: 'block',
                    label: 'Block',
                    amount: residual[index] - physicalTyped[index],
                    stage: 'mitigation',
                    operation: 'add',
                },
            ],
        })),
    );
    // resistedAmounts is the whole protection a hit met; magicResistedAmounts is what Barrier and Ward kept of the magic part alone.
    receipt.resistedAmounts = receipt.amounts.map((amount, index) =>
        Math.max(0, amount - receipt.defendedAmounts[index])
    );
    receipt.magicResistedAmounts = hits.map((hit, index) =>
        Math.max(0, magicToWard[index] - magicLeft[index])
    );
    receipt.magicBlockedAmounts = magicBlocked;
    receipt.magicAmounts = magicTyped;
    receipt.physicalAmounts = physicalTyped;
    receipt.blockableAmounts = blockable;
    receipt.guardBypassRemaining = receipt.guardBypass || 0;
    // The live apply spends the bypass exactly as planned: per contact, its physical share and its whole share.
    receipt.physicalBypassAmounts = physicalBypassed;
    receipt.guardBypassAmounts = bypassSpent;
}

/**
 * A Poise break staggers an enemy (staggerEnemy, called by the caller after the
 * log has the hit) and costs a player Stamina next turn (breaks.poiseActionLoss,
 * 1 by default). A player is never staggered by Poise: staggerPlayer can apply
 * more than the one Stamina a Poise break costs.
 */
function breakPoise(ctx, source, target)
{
    // FixCore (owner D13): the break is the Staggered stance (-SP, +Vulnerable), applied once the break is emitted.
    if (fixCoreEnabled(ctx))
    {
        const loss = target.kind === 'player'
            ? fixCoreStaggeredRules(ctx.fixCoreRules || ctx.gameProfile?.fixCoreRules).staminaLoss
            : 0;
        if (target.kind === 'player')
        {
            fixCoreStagger(ctx, target, { cause: 'poiseBreak' });
        }
        // `interrupted` only asks emitBreak to run the stagger; under Core it reports no interrupt (see prepareBreakInterrupt).
        return ['poiseBroken', {
            targetId: target.id,
            sourceId: source?.id,
            staminaLoss: loss,
            poiseBreak: true,
            ...(target.kind === 'enemy' ? { interrupted: true } : {}),
            ...seatOf(ctx, target),
        }];
    }
    const cost = 1;
    // An enemy is interrupted by interruptForBreak, after the hit's log, and has no Stamina to lose; a player pays here.
    const loss = target.kind === 'player' ? cost : 0;
    if (loss)
    {
        target.pendingActionLoss = (target.pendingActionLoss || 0) + loss;
    }
    return ['poiseBroken', {
        targetId: target.id,
        sourceId: source?.id,
        staminaLoss: loss,
        ...(target.kind === 'enemy' ? { interrupted: true } : {}),
        ...seatOf(ctx, target),
    }];
}

function applyExpandedDamage(ctx, source, target, base, tags, carrier = {})
{
    const planned = carrier.expansionContact;
    const profile = {
        ...carrier.combatProfile,
        range: carrier.combatProfile?.range || 'melee',
        targeting: carrier.combatProfile?.targeting || 'single',
    };
    const raw = planned
        ? planned.receipt.amounts[planned.index]
        : Math.floor(
            computeAttackDamage(ctx, source, target, base, tags, carrier, {
                matchups: false,
                beforeDefense: true,
            }) * (carrier.critMultiplier || 1),
        );
    const split = {
        splitBase: Math.max(0, Math.floor(base)),
        ratingBonus: cardRatingDamage(ctx, source, carrier, base),
        ratingPart: ratingBonusPart(ctx, carrier),
    };
    const tactical = planned?.receipt
        || Matchups.beginTacticalAction(ctx, source, target, carrier, [{
            ...profile,
            ...split,
            amount: raw,
        }], {
            ...Control.statusIncomingModifier(ctx, target, profile),
            restrictions: Control.controlRestrictions(ctx, target),
        });
    if (tactical.avoided || tactical.contactHits?.[planned?.index || 0] === false)
    {
        return 0;
    }
    if (carrier.critMultiplier > 1)
    {
        ctx.emit('critHit', {
            sourceId: source?.id,
            targetId: target.id,
            ...critSeats(ctx, source, target),
            multiplier: carrier.critMultiplier,
            amount: raw,
        });
    }
    prepareExpandedDefense(ctx, target, tactical, carrier);
    const contactIndex = planned?.index || 0;
    if (tactical.forceImmuneWhole?.[contactIndex])
    {
        // A Silenced creature is immune to Force: a hit that is all Force is negated whole, then it spends one stack.
        const type = ctx.combatExpansionRules.matchups.damageAliases[profile.damageType]
            || profile.damageType;
        Matchups.recordTacticalContact(tactical, { hpLoss: 0, blocked: 0, wardResisted: 0 });
        ctx.emit('damageDealt', {
            sourceId: source?.id,
            targetId: target.id,
            amount: 0,
            blocked: 0,
            wardResisted: 0,
            resisted: raw,
            immune: true,
            silencedImmune: true,
            damageType: type,
            blockRemaining: target.block || 0,
            ...(tactical.forceImmuneAmounts?.[contactIndex]
                ? { forceImmune: tactical.forceImmuneAmounts[contactIndex] }
                : {}),
            magicAmount: 0,
            physicalAmount: 0,
            ...seatOf(ctx, target),
            ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source) } : {}),
            ...(carrier.instanceId
                ? {
                    cardInstanceId: carrier.instanceId,
                    sourceHand: carrier.sourceHand,
                    grantedBy: carrier.grantedBy,
                }
                : {}),
            isAttack: true,
        });
        spendSilencedStack(ctx, target);
        return 0;
    }
    let amount = tactical.defendedAmounts[contactIndex] || 0;
    const spell = profile.camp === 'spell';
    // Matchup and control vulnerabilities precede typed defenses and Ward.
    const type = ctx.combatExpansionRules.matchups.damageAliases[profile.damageType]
        || profile.damageType;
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
    if (plannedWard > 0 && target.persistentWard?.value > 0)
    {
        const spend = Control.spendPersistentWard(ctx, target, plannedWard, {
            cause: 'damage',
            sourceId: source?.id,
            deferBreak: true,
        });
        wardSpent = spend.spent;
        if (spend.breakEvent)
        {
            breaks.push(['wardBroken', spend.breakEvent]);
        }
    }
    const plannedReduction = fixCoreEnabled(ctx)
        ? tactical.wardReducedAmounts?.[contactIndex] ?? plannedWard
        : plannedWard;
    // Revalidate the current active pool: status riders between contacts can change it.
    const liveWardReduction = fixCoreEnabled(ctx)
        ? (plannedWard > 0 && wardSpent > 0 ? plannedReduction : 0)
        : wardSpent;
    amount += plannedReduction - liveWardReduction;
    // Block soaks the physical part first, then the magic part the plan assigned it (owner, 2026-10-25); a pierce bypass spends none of it.
    const pool = 'block';
    const blockable = tactical.blockableAmounts?.[contactIndex] ?? (spell ? 0 : amount);
    // The plan spent the bypass over the whole hit, physical then magic, in contact order; the live apply follows it, so
    // a bypass the plan gave to one contact's magic is not carried to the next contact's physical part.
    const plannedBypass = tactical.physicalBypassAmounts?.[contactIndex];
    const bypass = plannedBypass === undefined
        ? Math.min(blockable, tactical.guardBypassRemaining || 0)
        : Math.min(blockable, plannedBypass);
    tactical.guardBypassRemaining -= plannedBypass === undefined
        ? bypass
        : Math.min(
            tactical.guardBypassRemaining || 0,
            tactical.guardBypassAmounts?.[contactIndex] ?? bypass,
        );
    const blockBefore = target[pool] || 0;
    const blocked = Math.min(Math.max(0, target[pool] || 0), Math.max(0, blockable - bypass));
    target[pool] = Math.max(0, (target[pool] || 0) - blocked);
    // The planned magic Block comes off what the live pool still holds; any shortfall (a rider spent Block between hits) lands as damage.
    const plannedMagicBlock = tactical.magicBlockedAmounts?.[contactIndex] || 0;
    const magicBlocked = Math.min(Math.max(0, target[pool] || 0), plannedMagicBlock);
    target[pool] = Math.max(0, (target[pool] || 0) - magicBlocked);
    amount += plannedMagicBlock - magicBlocked;
    if (blockBefore > 0 && !(target[pool] > 0))
    {
        breaks.push(['blockBroken', {
            targetId: target.id,
            sourceId: source?.id,
            ...seatOf(ctx, target),
            ...(Matchups.isSmashGuardBreak(tactical, target) ? { smash: true } : {}),
        }]);
    }
    // Poise is the physical twin of Ward and sits after Block: it soaks what Block left of the
    // physical part, and each physical hit it meets still lets at least 1 through. A magic part never meets it,
    // unless Ward is switched off: then the magic Barrier left joins the physical residual (as in prepareExpandedDefense).
    let hpLoss = amount - blocked;
    const poiseMeetsMagic = fixCoreEnabled(ctx) && fixCoreWardDisabled(ctx);
    const physicalLeft = Math.max(0, blockable - blocked)
        + (poiseMeetsMagic ? Math.max(0, amount - blockable) : 0);
    let poiseAbsorbed = 0;
    let poiseBroke = false;
    if (physicalLeft > 0 && target.persistentPoise)
    {
        syncPoiseMaximum(ctx, target);
        const poise = target.persistentPoise;
        if (poise.value > 0)
        {
            const passing = fixCoreEnabled(ctx)
                ? protectionReceipt(ctx, target, 'physical', physicalLeft).amount
                : Math.max(1, physicalLeft - poise.value);
            poiseAbsorbed = physicalLeft - passing;
            poise.value = Math.max(0, poise.value - poiseAbsorbed);
            hpLoss -= poiseAbsorbed;
            if (poise.value === 0)
            {
                poiseBroke = true;
                breaks.push(breakPoise(ctx, source, target));
            }
        }
    }
    const hpBefore = target.hp;
    if (hpLoss)
    {
        target.hp -= hpLoss;
    }
    // From here `amount` is what the hit did after Poise, as it is after Ward; the log adds each layer back.
    amount -= poiseAbsorbed;
    creditKnowledgeImpact(ctx, target, amount, tactical.knowledgeBonus > 0);
    Matchups.recordTacticalContact(tactical, {
        hpLoss,
        blocked: blocked + magicBlocked,
        wardResisted: resisted,
    });
    // `amount` already excludes the magic Block soaked, so the event adds it back: amount - blocked is the HP actually lost.
    ctx.emit('damageDealt', {
        sourceId: source?.id,
        targetId: target.id,
        amount: amount + magicBlocked,
        blocked: blocked + magicBlocked,
        wardResisted: ward,
        hpRemoved: Math.max(0, Math.min(hpLoss, hpBefore)),
        ...(fixCoreEnabled(ctx)
            ? {
                damageReceipt: damageReceipt(target.id, [{
                    ...tactical.damageReceipt?.hits?.[contactIndex],
                    incoming: raw,
                    physical: blockable,
                    magical: tactical.magicAmounts?.[contactIndex] || 0,
                    blocked: blocked + magicBlocked,
                    wardReduced: liveWardReduction,
                    poiseReduced: poiseAbsorbed,
                    hpLoss,
                    sources: tactical.damageReceipt?.hits?.[contactIndex]?.sources || [],
                }]),
            }
            : {}),
        // The hit as it arrived, before typed resistance or weakness: the log's starting figure.
        ...(Number.isFinite(tactical.amounts?.[contactIndex])
            ? { incoming: tactical.amounts[contactIndex] }
            : {}),
        // The blow before any status, matchup or critical modifier: the printed amount plus its rating bonus.
        ...(Number.isFinite(split.splitBase)
            ? { base: split.splitBase + (Number(split.ratingBonus) || 0) }
            : {}),
        // The whole protection before Block (typed reduction, immunity, Barrier, Ward), when it differs from the Ward figure.
        ...(resisted !== ward ? { resisted } : {}),
        ...(wardSpent
            ? { wardAbsorbed: wardSpent, wardRemaining: target.persistentWard?.value || 0 }
            : {}),
        ...(poiseAbsorbed
            ? { poiseAbsorbed, poiseRemaining: target.persistentPoise?.value || 0 }
            : {}),
        // The Force (Arcane) part a Silenced target was immune to; the rest of the hit landed.
        ...(tactical.forceImmuneAmounts?.[contactIndex]
            ? { forceImmune: tactical.forceImmuneAmounts[contactIndex] }
            : {}),
        damageType: type,
        blockRemaining: target.block || 0,
        // The hit's typed parts before Barrier and Ward: magicAmount + physicalAmount is the hit.
        magicAmount: tactical.magicAmounts?.[contactIndex] || 0,
        physicalAmount: tactical.physicalAmounts?.[contactIndex] || 0,
        ...seatOf(ctx, target),
        ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(source) } : {}),
        ...(carrier.instanceId
            ? {
                cardInstanceId: carrier.instanceId,
                sourceHand: carrier.sourceHand,
                grantedBy: carrier.grantedBy,
            }
            : {}),
        isAttack: true,
    });
    // A hit with a Force part spends one Silenced stack once it has landed.
    if (tactical.silencedImmune?.[contactIndex])
    {
        spendSilencedStack(ctx, target);
    }
    // A Ward or Poise break interrupts an enemy: its prepared action is cancelled. emitBreak settles
    // whether it really did (a killing hit or a refused stagger does not) before the break is logged.
    for (const [type, payload] of breaks)
    {
        if (type === 'wardBroken' || type === 'poiseBroken')
        {
            Control.emitBreak(
                ctx,
                target,
                type,
                payload,
                type === 'poiseBroken' ? 'poiseBreak' : 'wardBreak',
            );
        }
        else
        {
            ctx.emit(type, payload);
        }
    }
    if (hpLoss)
    {
        ctx.emit('hpLost', {
            targetId: target.id,
            amount: hpLoss,
            cause: 'attack',
            ...seatOf(ctx, target),
        });
    }
    // Owner 2026-11-13: Sweep breaks Counter, Smash breaks Defend; the Smash's damage is the hit before matchup and defense (after any stagger this hit caused, so a stagger is not double-handled).
    Matchups.BreakStanceOnHit(ctx, source, target, carrier, {
        blockBefore,
        incoming: tactical.rawAmounts?.[contactIndex] ?? raw,
    });
    // Independent pressure resolves even when all direct damage met protection.
    if (!carrier.combatReaction)
    {
        for (
            const effect of Matchups.matchupRiderEffects(ctx, source, target, carrier, {
                amount,
                hpLoss,
            })
        )
        {
            if (['applyStatus', 'buildup'].includes(effect.op))
            {
                const authored = effect.amount ?? effect.stacks;
                // Automatic damage-type and technique riders keep their own content budget.
                // Only queued authored applyStatus/buildup effects receive the Spell stance bonus.
                const pressure = Control.applyStatusPressure(
                    ctx,
                    target,
                    effect.status,
                    authored,
                    source,
                    {
                        camp: effect.camp || profile.camp,
                        actionKey: carrier.expansionGroup?.key
                            || `${ctx.turn}:${carrier.instanceId || 'reaction'}`,
                    },
                );
                Matchups.recordTacticalStatus(tactical, pressure);
            }
            else if (effect.op === 'poiseDamage')
            {
                dealPoiseDamage(ctx, target, effect.amount, {
                    cause: `rider:${effect.rider || type}`,
                    carrier,
                    source,
                    blockAtHit: tactical?.blockBefore,
                });
            }
            // Holy's cleanse (target 'self' = the attacker) resolves as on the v1 path;
            // without this a v2 Holy hit cleansed nothing (SPEC §4.7).
            else if (effect.op === 'removeStatus')
            {
                ctx.enqueue({
                    effect,
                    source,
                    owner: source,
                    target,
                    card: { ...carrier, combatReaction: true },
                    meta: { combatDamageRider: true },
                });
            }
        }
    }
    if (
        profile.school === 'lightning' && Control.electricalTraits(ctx, target).conductive
        && source?.alive && !Control.electricalTraits(ctx, source).grounded && amount > 0
    )
    {
        const backlash = Math.floor(amount / 4);
        if (backlash)
        {
            applyLoseHp(ctx, source, backlash, 'conductiveBacklash');
        }
    }
    afterHpChange(ctx, target, { sourceId: source?.id });
    return amount;
}

/** Host-only Arcane Exposure mutation, reached only after final HP loss. */
function applyArcaneExposure(ctx, source, target, carrier)
{
    if (!target || target.kind !== 'enemy' || !target.arcaneExposure || !carrier)
    {
        return;
    }
    const schoolMult =
        ((ctx.registries.balance || {}).arcaneExposure || {}).schoolBuildupMultipliers || {};
    const school = carrier.damageSchool;
    const perHit = carrier.exposureBuildupPerHit;
    const mapped = Number.isFinite(schoolMult[school]) ? schoolMult[school] : 0;
    if (!Number.isInteger(perHit) || perHit <= 0 || mapped <= 0)
    {
        return;
    }
    // The hit's SOURCE may multiply its buildup: an `exposureBuildupMult` passive
    // on a relic it owns or a property it has mounted (a wand's `overcharge`).
    // Exactly 1 when neither carries one, so every existing hit is unchanged.
    const sourceMult = passiveMult(
        ctx.registries,
        (source && source.relicIds) || [],
        'exposureBuildupMult',
        Properties.propertyMountsOf(ctx, source),
    );
    addArcaneExposure(ctx, source, target, {
        school,
        attempted: perHit,
        amountFor: (cfg) => Math.floor(perHit * mapped * cfg.buildupMultiplier * sourceMult),
    });
}

/**
 * addArcaneExposure(ctx, source, target, { school, attempted, amountFor }) —
 * THE ONE PATH buildup reaches a meter: a hit's (applyArcaneExposure) and a
 * direct pour's (the `arcaneBuildup` opcode, plan phase 8). Immune and locked
 * targets refuse by name; the amount is read off the target's own config once
 * it is known to be configured; a fill resets to zero and breaks.
 */
export function addArcaneExposure(ctx, source, target, { school, attempted = null, amountFor })
{
    if (!target || target.kind !== 'enemy' || !target.arcaneExposure)
    {
        return 0;
    }
    const cfg = target.arcaneExposure;
    if (cfg.mode === 'immune')
    {
        ctx.emit('arcaneExposureRefused', {
            targetId: target.id,
            sourceId: source && source.id,
            reason: 'immune',
            school,
            attempted,
        });
        return 0;
    }
    if (cfg.mode !== 'configured')
    {
        return 0;
    }
    if (statuses.hasStatus(target, cfg.onBreak.status))
    {
        ctx.emit('arcaneExposureRefused', {
            targetId: target.id,
            sourceId: source && source.id,
            reason: 'locked',
            school,
            attempted,
        });
        return 0;
    }
    const amount = Math.floor(amountFor(cfg));
    if (amount <= 0)
    {
        return 0;
    }
    cfg.value += amount;
    ctx.emit('arcaneExposureChanged', {
        targetId: target.id,
        sourceId: source && source.id,
        school,
        amount,
        value: cfg.value,
        threshold: cfg.threshold,
    });
    if (cfg.value < cfg.threshold)
    {
        return amount;
    }
    cfg.value = 0; // authored resetMode=zero; overflowPolicy=discard
    ctx.emit('arcaneBreak', {
        targetId: target.id,
        sourceId: source && source.id,
        school,
        threshold: cfg.threshold,
        status: cfg.onBreak.status,
        value: cfg.onBreak.value,
        duration: cfg.onBreak.duration,
    });
    statuses.applyStatus(ctx, target, cfg.onBreak.status, cfg.onBreak.value, source);
    if (target.statuses[cfg.onBreak.status])
    {
        target.statuses[cfg.onBreak.status].duration = cfg.onBreak.duration;
    }
    return amount;
}

// Owner, 2026-11-18: `effects.blockGainMultiplier` scales every configured Block gain, both sides (the live Block preview calls computeBlockGain).
const BlockGainScale = ctx =>
{
    const m = configuredModule(ctx, 'effects')?.blockGainMultiplier;
    return Number.isFinite(m) && m >= 0 ? m : 1;
};
// Owner, 2026-11-20: each Dexterity stack (a `blockAdd` status) adds `effects.statusBlockWeight` Block to every Block CARD played after it
// (a player card or an enemy move card), after the scale, so +1 Dexterity is +1 Block on the next card. Protection that is not a played
// card gets none: Defend-stance turn protection, the Dodge Roll guard, a power's or status's `block`, a Counter's Ward share, a synthetic
// stance-entry guard (#2912 review). Absent (profiles saved before) = 0: the status added nothing.
const PlayedBlockCard = card =>
    !!card && !card.syntheticDefense && !card.combatReaction && !card.skipRatingBonus
    && !!(card.cardId || card.moveId);
const StatusBlockAdd = (ctx, entity, card) =>
{
    if (!PlayedBlockCard(card))
    {
        return 0;
    }
    const w = configuredModule(ctx, 'effects')?.statusBlockWeight;
    return Number.isFinite(w) && w > 0
        ? Math.floor(statuses.getAdd(ctx, entity, 'blockAdd') * w)
        : 0;
};

// Stance Block bonuses (stanceBenefits.js) and the triangle's defend winner multiply here.
function configuredBlockGain(ctx, entity, base, card)
{
    if (!configuredModule(ctx, 'defenses')?.include?.includes('block'))
    {
        return 0;
    }
    const dr = fixCoreEnabled(ctx)
        ? ratingValue(ctx, entity, 'dr')
        : entity?.ratings?.dr || 0;
    const rated = base + dr * ChannelWeight(configuredModule(ctx, 'effects'), 'dr');
    const scaled = rated
        * stanceEffectiveness(ctx, entity, card)
        * BlockGainMultiplier(ctx, entity, card)
        * FluxMultiplier(ctx, entity, card)
        * BlockGainScale(ctx)
        * TriangleBlockMultiplier(ctx, entity, card);
    return Math.max(0, Math.floor(scaled) + StatusBlockAdd(ctx, entity, card));
}
/**
 * computeBlockGain(ctx, entity, base) → final integer block gain:
 * base + the eligible rating bonus + per-stack 'blockAdd' modifiers,
 * × 'blockGainedMult' modifiers (DR scales spell Block, PR scales spell Ward),
 * floored, min 0 (SPEC §4.2). Pure. Cap NOT applied here.
 */
export function computeBlockGain(ctx, entity, base, card = null)
{
    if (configuredCombat(ctx))
    {
        return configuredBlockGain(ctx, entity, base, card);
    }
    const split = computeSpellDefenseGain(ctx, entity, base, card);
    if (split)
    {
        return split.block + split.ward;
    }
    let amt = base + Ratings.cardRatingBonus(ctx, entity, card, 'block', base)
        + statuses.getAdd(ctx, entity, 'blockAdd');
    amt *= statuses.getMult(ctx, entity, 'blockGainedMult')
        * stanceEffectiveness(ctx, entity, card);
    amt = Math.floor(amt);
    return amt < 0 ? 0 : amt;
}

/**
 * The exact parts both execution and live card previews consume. Split the
 * base protection once, add DR only to Block and PR only to Ward, then apply
 * guard modifiers while retaining the old once-floored total.
 */
export function computeSpellDefenseGain(ctx, entity, base, card = null)
{
    if (ctx.combatExpansionVersion !== 2 || !spellDefenseSplit(card, base))
    {
        return null;
    }
    const add = statuses.getAdd(ctx, entity, 'blockAdd');
    const parts = spellDefenseSplit(card, base + add);
    const bonus = Ratings.spellDefenseRatingBonuses(ctx, entity, card, base);
    const nominalBlock = parts.block + bonus.block;
    const nominalWard = parts.ward + bonus.ward;
    // Owner, 2026-11-18: a spell's Block and Ward split takes `effects.blockGainMultiplier` on its total, as every other configured Block gain does.
    const total = Math.max(
        0,
        Math.floor(
            (base + add + bonus.block + bonus.ward)
                * statuses.getMult(ctx, entity, 'blockGainedMult')
                * (configuredCombat(ctx) ? BlockGainScale(ctx) : 1),
        ),
    );
    if (!(total > 0))
    {
        return { block: 0, ward: 0 };
    }
    // A negative Block add may exceed the base, but must still reduce ratings.
    // Allocate the final total over the remaining nominal portions in that case.
    if (!(nominalBlock + nominalWard > 0))
    {
        return spellDefenseSplit(card, total);
    }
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
export function computeMeterGuardGain(ctx, entity, base, card = null)
{
    const amt = Math.floor(base + Ratings.cardRatingBonus(ctx, entity, card, 'block', base));
    return amt < 0 ? 0 : amt;
}

/**
 * gainMeterGuard — adds to entity.poiseGuard or entity.wardGuard. The guard
 * absorbs physical (Poise) or magical (Ward) impact before the matching meter
 * fills (combatRatings.js absorbMeterGuard) and clears at the start of its
 * owner's turn, with Block.
 */
export function gainMeterGuard(ctx, entity, meter, base, card = null)
{
    if (!entity.alive)
    {
        return 0;
    }
    if (usesSingleBreakMeter(ctx) && meter === 'ward')
    {
        meter = 'poise';
    }
    const amt = computeMeterGuardGain(ctx, entity, base, card);
    const key = meter + 'Guard';
    if (amt > 0)
    {
        entity[key] = (entity[key] || 0) + amt;
    }
    ctx.emit('meterGuardGained', {
        targetId: entity.id,
        meter,
        amount: amt,
        total: entity[key] || 0,
        // The weight-priced Dodge Roll's guard is the dodge visual's cue
        // (model/combatEffectEvents.js); any other gainPoise card is not a dodge.
        ...(card?.cardId && ctx.registries.cards.has(card.cardId)
                && ctx.registries.cards.get(card.cardId).weightClassPriced
            ? { dodge: true }
            : {}),
        ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(entity) } : {}),
    });
    return amt;
}

// Both protection opcodes share the spell-defense allocation. Rating and
// status modifiers were computed on the total; neither portion reapplies them.
function gainSpellDefenseAmount(ctx, entity, split, card)
{
    const block = split.block > 0 ? gainBlockAmount(ctx, entity, split.block, card, false) : 0;
    const ward = split.ward > 0 ? refillWardShare(ctx, entity, split.ward, card) : 0;
    return block + ward;
}

/** gainBlock — mutating block gain with 'blockCap' modifier honored. */
export function gainBlock(ctx, entity, base, card = null)
{
    if (configuredCombat(ctx) && !fixCoreEnabled(ctx))
    {
        const amount = computeBlockGain(ctx, entity, base, card);
        entity.block = (entity.block || 0) + amount;
        ctx.emit('blockGained', { targetId: entity.id, amount, total: entity.block });
        return amount;
    }
    if (!entity.alive)
    {
        return 0;
    }
    if (fixCoreEnabled(ctx) && !card?.syntheticDefense && (card?.cardId || card?.moveId))
    {
        return gainBlockAmount(ctx, entity, computeBlockGain(ctx, entity, base, card), card);
    }
    if (ctx.combatExpansionVersion === 2)
    {
        const split = computeSpellDefenseGain(ctx, entity, base, card);
        if (split)
        {
            return gainSpellDefenseAmount(ctx, entity, split, card);
        }
    }
    if (ctx.combatExpansionVersion === 2 && card?.combatProfile)
    {
        const share = contactMagicShare(ctx, {
            ...card.combatProfile,
            ...(Number.isFinite(card.magicShare) ? { magicShare: card.magicShare } : {}),
        });
        // A whole magic guard is Barrier (refilling Ward first). A split guard gives its magic share that way and the rest as Block.
        if (share >= 1)
        {
            return gainBarrier(ctx, entity, base, card);
        }
        if (share > 0)
        {
            const amount = computeBlockGain(ctx, entity, base, card);
            const magic = Math.floor(amount * share + 1e-9);
            if (magic > 0)
            {
                refillWardShare(ctx, entity, magic, card);
            }
            if (amount - magic > 0)
            {
                gainBlockAmount(ctx, entity, amount - magic, card, false);
            }
            return amount;
        }
    }
    return gainBlockAmount(
        ctx,
        entity,
        computeBlockGain(ctx, entity, base, card),
        card,
        isMagicalAttack(ctx, card),
    );
}

// The Block a guard lays down. A magical guard's Block is also Ward-provenance (wardBlock) unless it is a split guard's physical part.
function gainBlockAmount(ctx, entity, amount, card = null, wardProvenance = false)
{
    let amt = amount;
    const cap = statuses.getCap(ctx, entity, 'blockCap');
    if (cap != null && entity.block + amt > cap)
    {
        amt = Math.max(0, cap - entity.block);
    }
    reconcileWardBlock(entity);
    entity.block += amt;
    if (fixCoreEnabled(ctx) && amt > 0 && !card?.syntheticDefense && (card?.cardId || card?.moveId))
    {
        syncWardMaximum(ctx, entity);
        syncPoiseMaximum(ctx, entity);
        if (!fixCoreWardDisabled(ctx))
        {
            Control.restorePersistentWard(ctx, entity, amt, {
                source: 'block-card',
                overflow: false,
                modifierPercent: 0,
            });
        }
        Control.restorePersistentPoise(ctx, entity, amt, { source: 'block-card', overflow: false });
    }
    if (amt > 0 && card && wardProvenance)
    {
        entity.wardBlock = (entity.wardBlock || 0) + amt;
    }
    // Block laid by an Earth card is not bypassed by a built-in Pierce (owner, 2026-11-18); it is read as min(earthBlock, block).
    const earth = fixCoreEnabled(ctx)
        ? fixCorePierceRules(fixCoreRules(ctx, entity)).earthSource
        : null;
    if (amt > 0 && earth && (card?.tags || card?.authoredTags || []).includes(`school:${earth}`))
    {
        entity.earthBlock = Math.min((entity.earthBlock || 0) + amt, entity.block);
    }
    ctx.emit('blockGained', {
        targetId: entity.id,
        amount: amt,
        // A guard no card raised names what did (a Defend stance's turn-start protection), for the log.
        ...(card?.logSource ? { source: card.logSource } : {}),
        ...wardBlockReceipt(entity),
        ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(entity) } : {}),
        // The card that raised it, when one did (engine/skillXp.js pays its piece's
        // group), and in co-op the seat that played it — a guard cast on an ally
        // is the caster's shield work, not the ally's.
        ...(card && card.instanceId
            ? {
                cardInstanceId: card.instanceId,
                sourceHand: card.sourceHand,
                grantedBy: card.grantedBy,
                ...(Object.hasOwn(card, 'usedArmamentId')
                    ? { usedArmamentId: card.usedArmamentId }
                    : {}),
                ...(ctx.playerIdForEntity && ctx.playerKey
                    ? { sourcePlayerId: ctx.playerKey }
                    : {}),
            }
            : {}),
    });
    return amt;
}

// Every player entity is id 'player', so in co-op an hpLost receipt names the
// seat it cost, as damageDealt does; readers (triggers, haptics) cannot tell an
// ally from the owner by targetId alone. Solo stamps nothing.
function seatOf(ctx, target)
{
    return ctx.playerIdForEntity && target.kind === 'player'
        ? { targetPlayerId: ctx.playerIdForEntity(target) }
        : {};
}

/** loseHp — direct HP loss: ignores ALL attack modifiers AND block (SPEC §4.2). */
export function applyLoseHp(ctx, target, amount, cause = 'effect', death = {})
{
    if (!target || !target.alive)
    {
        return 0;
    }
    const n = Math.max(0, Math.floor(amount));
    if (n === 0)
    {
        return 0;
    }
    target.hp -= n;
    ctx.emit('hpLost', { ...seatOf(ctx, target), targetId: target.id, amount: n, cause });
    afterHpChange(ctx, target, death);
    return n;
}

export function applyHeal(ctx, target, amount)
{
    if (!target || !target.alive)
    {
        return 0;
    }
    const n = Math.max(0, Math.floor(amount));
    const gained = Math.min(n, target.maxHp - target.hp);
    target.hp += gained;
    const playerId = target.kind === 'player' && typeof ctx.playerIdForEntity === 'function'
        ? ctx.playerIdForEntity(target)
        : null;
    ctx.emit('healed', {
        targetId: target.id,
        // `playerId` for the readers that always had it; `targetPlayerId` so
        // eventTargetIsOwner resolves the HEALED seat in co-op, as it does for a
        // hit — an ally's heal is the ally's, not the active seat's.
        ...(playerId ? { playerId, targetPlayerId: playerId } : {}),
        amount: gained,
        requested: n,
    });
    afterHpChange(ctx, target);
    return gained;
}

function afterHpChange(ctx, target, death = {})
{
    if (target.hp > 0)
    {
        proposalThreshold(ctx, target);
    }
    // THE DEATH-PREVENTION HOOK (SPEC §14.3): the player about to drop to 0 HP
    // spends one revive token from the fight's copy of the counts and rises at
    // hpPct of max. The copy rides the combat snapshot, so a fight saved after a
    // revive and reloaded still has the token spent; the run's owner settles it
    // back at combat end. Solo only: a co-op seat carries no consumables.
    if (
        target.hp <= 0 && target.alive && target.kind === 'player' && target === ctx.player
        && ctx.consumables
    )
    {
        const token = reviveTokenFor(ctx.registries, ctx.consumables);
        if (token)
        {
            adjustCount(ctx.consumables, token.id, -1);
            target.hp = reviveHp(target.maxHp, token.hpPct);
            ctx.emit('reviveSpent', {
                targetId: target.id,
                consumableId: token.id,
                hp: target.hp,
                left: ctx.consumables[token.id] || 0,
            });
        }
    }
    if (target.hp <= 0 && target.alive)
    {
        target.hp = 0;
        target.alive = false;
        if (target.kind === 'enemy')
        {
            ctx.emit('enemyDied', { targetId: target.id, enemyId: target.enemyId, ...death });
        }
        // Player death is finalized by combat.js's end-of-combat check.
    }
    Triggers.checkPhases(ctx);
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
export function fixCoreStagger(ctx, entity, options = {})
{
    const rules = fixCoreStaggeredRules(ctx.fixCoreRules || ctx.gameProfile?.fixCoreRules);
    // The hit that broke Poise still earns its Counter return: remember the spent Counter for the action's completion (SPEC §17).
    // (Card-stack rule: the charge stays armed while stacks remain, so an armed Counter is remembered too.)
    if (
        entity?.combatCounter?.charges === 0
        || (entity?.combatCounter && CounterStackRule(ctx, entity))
    )
    {
        entity.combatCounterStaggered = entity.combatCounter.serial;
    }
    Matchups.clearCombatCounter(entity, ctx);
    // Owner, 2026-11-14: under `poise.breakRule: "broken"` a Poise break (only that cause) makes the owner Broken (brokenRule.js)
    // instead of Staggered; weakness and Smash-advantage staggers keep the stance below.
    const broken = options.cause === 'poiseBreak' ? FixCoreBrokenRules(ctx) : null;
    if (broken)
    {
        return { cancelledMove: BreakCombatant(ctx, entity, broken) };
    }
    if (rules.stance)
    {
        entity.combatStance = fixCoreStaggeredStance(entity, rules);
        ctx.emit('combatStanceChanged', { targetId: entity.id, maneuver: 'staggered' });
    }
    if (rules.staminaLoss > 0)
    {
        if (entity.kind === 'player')
        {
            entity.pendingActionLoss = (entity.pendingActionLoss || 0) + rules.staminaLoss;
        }
        else
        {
            entity.pendingStaminaLoss = (entity.pendingStaminaLoss || 0) + rules.staminaLoss;
        }
    }
    if (rules.vulnerableStacks > 0)
    {
        statuses.applyStatus(ctx, entity, 'vulnerable', rules.vulnerableStacks, entity);
    }
    if (entity.kind === 'player')
    {
        ctx.emit('playerStaggered', {
            targetId: entity.id,
            actionLoss: rules.staminaLoss,
            statuses: rules.vulnerableStacks > 0 ? { vulnerable: rules.vulnerableStacks } : {},
            ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(entity) } : {}),
            ...(options.cause ? { cause: options.cause } : {}),
        });
    }
    return { cancelledMove: null };
}

function staggerRefused(ctx, enemy)
{
    return !enemy || enemy.kind !== 'enemy' || !enemy.alive;
}

export function staggerEnemy(ctx, enemy, options = {})
{
    if (staggerRefused(ctx, enemy))
    {
        return false;
    }
    if (fixCoreEnabled(ctx))
    {
        // Owner D13: Staggered is a stance (-1 SP, +1 Vulnerable), not a skipped turn or a stacking status.
        const { cancelledMove } = fixCoreStagger(ctx, enemy, options);
        ctx.emit('enemyStaggered', {
            targetId: enemy.id,
            enemyId: enemy.enemyId,
            cancelledMove,
            ...(options.cause ? { cause: options.cause } : {}),
        });
        return true;
    }
    Matchups.clearCombatCounter(enemy, ctx);
    const cancelled = enemy.pendingMove ? enemy.pendingMove.moveId : null;
    enemy.pendingMove = null;
    enemy.skipNextTurn = true;
    enemy.intent = { kind: 'staggered', moveId: null };
    ctx.emit('enemyStaggered', {
        targetId: enemy.id,
        enemyId: enemy.enemyId,
        cancelledMove: cancelled,
        ...(options.cause ? { cause: options.cause } : {}),
    });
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
export function growPoiseMeter(ctx, entity)
{
    const cfg = (ctx.registries.balance && ctx.registries.balance.poise) || {};
    const growth = cfg.growthMult != null ? cfg.growthMult : 1.25;
    if (growth === 1 || statuses.anyCombatantFlag(ctx, 'meterMaxGrowthDisabled'))
    {
        return;
    }
    entity.poiseMeter.max = Math.ceil(entity.poiseMeter.max * growth);
    // COUNTED, not multiplied. A later restamp from the receipt (an armament
    // swap, a restored fight) replays the same rounded steps; one compound
    // multiply would land a point low, because each live fill rounds up
    // before the next (Codex, #1203).
    entity.poiseMeter.growths = (entity.poiseMeter.growths || 0) + 1;
    entity.poiseMeter.growthMult = growth;
}

export function breakEnemy(ctx, enemy, origin = { kind: 'meter', id: 'poise', ownerId: enemy?.id })
{
    if (!staggerEnemy(ctx, enemy))
    {
        return false;
    }
    // Outside Core 2 (FixCore owns the versioned riders there) the break still
    // runs balance.poise.onFill; the sim's unconfigured fights depend on it.
    if (!fixCoreEnabled(ctx))
    {
        const cfg = (ctx.registries.balance && ctx.registries.balance.poise) || {};
        for (const eff of cfg.onFill || [])
        {
            ctx.enqueue({
                effect: eff,
                source: enemy,
                owner: enemy,
                target: enemy,
                meta: origin ? { triggeredBy: origin } : {},
            });
        }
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
export function staggerPlayer(ctx, player)
{
    Matchups.clearCombatCounter(player, ctx);
    const cfg = (((ctx.registries.balance || {}).stagger || {}).player) || {};
    const actionLoss = Number.isInteger(cfg.actionLoss) ? cfg.actionLoss : 0;
    const applied = {};
    for (const [status, stacks] of Object.entries(cfg.statuses || {}))
    {
        if (!(stacks > 0))
        {
            continue;
        }
        statuses.applyStatus(ctx, player, status, stacks, null);
        applied[status] = stacks;
    }
    player.pendingActionLoss = (player.pendingActionLoss || 0) + actionLoss;
    // The seat, in co-op: every player entity is `player`, so the receipt
    // names the member as the other player-side events do.
    ctx.emit('playerStaggered', {
        targetId: player.id,
        actionLoss,
        statuses: applied,
        ...(ctx.playerIdForEntity ? { targetPlayerId: ctx.playerIdForEntity(player) } : {}),
    });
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
export function dealPoiseDamage(
    ctx,
    entity,
    amount,
    {
        knowledgeMatchup = false,
        cause = null,
        source = null,
        cardId = null,
        carrier = null,
        blockAtHit = 0,
    } = {},
)
{
    // `source` and `cardId` only name who dealt it in the receipt (an explicit amount never reads the source); `carrier` is the hit it rides on,
    // `blockAtHit` the Block the target held when that hit arrived (the hit may have spent it since).
    if (!PoiseEnabled(ctx))
    {
        return;
    }
    if (configuredCombat(ctx))
    { // Core Poise never fills a legacy break meter; extra Poise damage drains the pool.
        if (fixCoreEnabled(ctx))
        {
            drainFixCorePoise(ctx, source, entity, amount, carrier, blockAtHit);
        }
        return;
    }
    if (!entity || !entity.alive || (entity.kind !== 'enemy' && entity.kind !== 'player'))
    {
        return;
    }
    if (!entity.poiseMeter || !(entity.poiseMeter.max > 0))
    {
        return;
    }
    const isEnemy = entity.kind === 'enemy';
    // A Poise guard (gainPoise) takes the impact before the meter does.
    const n = Math.max(0, Math.floor(amount)) - Ratings.absorbMeterGuard(entity, 'poise', amount);
    if (n <= 0)
    {
        return;
    }
    creditKnowledgeImpact(ctx, entity, n, knowledgeMatchup);
    entity.poiseMeter.value += n;
    let guard = 0;
    while (entity.poiseMeter.value >= entity.poiseMeter.max)
    {
        if (++guard > 100)
        {
            throw new Error('Poise meter fill loop did not terminate');
        }
        entity.poiseMeter.value -= entity.poiseMeter.max;
        ctx.emit('meterFilled', {
            targetId: entity.id,
            meter: 'poise',
            threshold: entity.poiseMeter.max,
            ...(!isEnemy && ctx.playerIdForEntity
                ? { targetPlayerId: ctx.playerIdForEntity(entity) }
                : {}),
        });
        if (isEnemy)
        {
            breakEnemy(ctx, entity);
        }
        else
        {
            staggerPlayer(ctx, entity);
        }
        growPoiseMeter(ctx, entity);
    }
}

// ---------------------------------------------------------------------------
// Card pile operations
// ---------------------------------------------------------------------------

/**
 * drawCards(ctx, n) — draw with reshuffle (stream 'shuffle') when the draw
 * pile empties; cards past the hand limit overflow to discard (SPEC §4.1(3)).
 */
export function drawCards(ctx, n)
{
    for (let i = 0; i < n; i++)
    {
        if (ctx.handRules && ctx.piles.hand.length >= ctx.handMax)
        {
            return;
        }
        if (ctx.piles.draw.length === 0)
        {
            if (ctx.handRules?.reshuffle === false)
            {
                return;
            }
            if (ctx.piles.discard.length === 0)
            {
                return;
            }
            // Play in deck order (SPEC §14.1) returns the discard in deck order and
            // rolls nothing; the `shuffleDiscardIntoDraw` effect still shuffles.
            if (ctx.orderedDraw)
            {
                returnDiscardInOrder(ctx);
            }
            else
            {
                reshuffleDiscardIntoDraw(ctx);
            }
        }
        const card = ctx.piles.draw.shift();
        if (ctx.piles.hand.length >= ctx.handMax)
        {
            ctx.piles.discard.push(card);
            ctx.emit('cardDiscarded', {
                cardInstanceId: card.instanceId,
                cardId: card.cardId,
                reason: 'handFull',
            });
        }
        else
        {
            ctx.piles.hand.push(card);
            ctx.emit('cardDrawn', { cardInstanceId: card.instanceId, cardId: card.cardId });
        }
    }
}

/**
 * discardFromHand(ctx, n) — the discard op's body, one home for both callers:
 * the 'discard' effect below and the ?shotHand pose (main.js), which needs to
 * reach a small hand through the same door a played-down hand goes through —
 * same splice, same pile, same event. Non-random takes from the right end,
 * exactly as the op always has.
 */
export function discardFromHand(ctx, n, { random = false } = {})
{
    for (let i = 0; i < n && ctx.piles.hand.length > 0; i++)
    {
        const idx = random
            ? Math.floor(ctx.rng.float('misc') * ctx.piles.hand.length)
            : ctx.piles.hand.length - 1;
        const card = ctx.piles.hand.splice(idx, 1)[0];
        ctx.piles.discard.push(card);
        ctx.emit('cardDiscarded', {
            cardInstanceId: card.instanceId,
            cardId: card.cardId,
            reason: random ? 'random' : 'effect',
            explicit: true,
            sourceId: ctx.player?.id,
            ...(ctx.playerKey ? { sourcePlayerId: ctx.playerKey, playerId: ctx.playerKey } : {}),
        });
    }
}

export function returnDiscardInOrder(ctx)
{
    ctx.piles.draw.push(...orderedReturn(ctx.piles.discard, ctx.orderedDraw.order));
    ctx.piles.discard.length = 0;
    ctx.emit('deckShuffled', { size: ctx.piles.draw.length, ordered: true });
}

export function reshuffleDiscardIntoDraw(ctx)
{
    ctx.piles.draw.push(...ctx.piles.discard);
    ctx.piles.discard.length = 0;
    ctx.piles.draw = ctx.rng.shuffle('shuffle', ctx.piles.draw);
    ctx.emit('deckShuffled', { size: ctx.piles.draw.length });
}

// ---------------------------------------------------------------------------
// Target + amount resolution
// ---------------------------------------------------------------------------

function livingEnemies(ctx)
{
    return (ctx.enemies || []).filter((e) => e.alive);
}

/**
 * resolveTargets(ctx, action, targetSpec) → entity array for one application.
 * Closed target set (SPEC §3.4): self | enemy | allEnemies | randomEnemy | otherEnemy |
 * player | owner. An omitted target falls back to the action's contextual
 * target, then its source.
 */
export function resolveTargets(ctx, action, targetSpec)
{
    const committedRangeTargets = RangeLineage.rangeTargetsFor(ctx, action);
    if (committedRangeTargets)
    {
        return committedRangeTargets;
    }
    const group = action.meta?.expansionGroup;
    const generic = !['damage', 'applyStatus', 'buildup'].includes(action.effect?.op);
    const refs = group?.begun && generic
        ? action.meta?.expansionTargets?.[action.meta?.expansionExecutionRepeat || 0]
        : null;
    const targets = refs
        ? refs.map(ref => Expanded.expansionEntity(ctx, ref)).filter(entity =>
            Expanded.expansionTargetPresent(ctx, entity)
        )
        : resolveRawTargets(ctx, action, targetSpec);
    const eligible = targets.filter(entity =>
        !group?.targets?.[ctx.playerIdForEntity?.(entity) || entity.id]?.receipt?.avoided
    );
    return targetSpec === 'allEnemies' && action.card?.targetLimit !== undefined
        ? eligible.slice(
            0,
            Math.max(0, evalNum(ctx, action, action.card.targetLimit, eligible.length)),
        )
        : eligible;
}

function resolveRawTargets(ctx, action, targetSpec)
{
    switch (targetSpec)
    {
        case undefined:
        case null:
            return [action.target || action.source].filter(Boolean);
        case 'self':
            return [action.source].filter(Boolean);
        case 'owner':
            return [action.owner || action.source].filter(Boolean);
        case 'player':
            return [ctx.player].filter(Boolean);
        case 'enemy':
        {
            if (action.target && action.target.kind === 'enemy' && action.target.alive)
            {
                return [action.target];
            }
            if (action.source && action.source.kind === 'enemy')
            {
                return [ctx.player].filter(Boolean);
            }
            const living = livingEnemies(ctx);
            return living.length ? [living[0]] : [];
        }
        case 'allEnemies':
            return livingEnemies(ctx);
        case 'otherEnemies':
        {
            // Every living enemy but the one the firing event names (and the
            // action's own target): a break's ripple reaches the others.
            const named = action.meta && action.meta.event ? action.meta.event.targetId : null;
            return livingEnemies(ctx).filter((e) => e !== action.target && e.id !== named);
        }
        case 'otherEnemy':
        {
            // One living enemy other than the action's target (the upgrade's second target at half damage); none when the target fights alone.
            const other = livingEnemies(ctx).find((e) => e !== action.target);
            return other ? [other] : [];
        }
        case 'randomEnemy':
        {
            const living = livingEnemies(ctx);
            return living.length ? [ctx.rng.pick('misc', living)] : [];
        }
        // Owner 2026-11-17: there are no ally mechanics yet, so in a solo fight an ally effect reaches no one (it used to fall back to the
        // player). A saved deck that still holds an ally card plays it safely: its ally part does nothing, its own parts still apply.
        case 'allAllies':
            return ctx.players
                ? [...ctx.players.values()].filter(p => p.connected && p.entity.alive).map(p =>
                    p.entity
                )
                : [];
        case 'ally':
        {
            // Co-op: the explicitly aimed living teammate. Solo, or no teammate picked: no one (owner, 2026-11-17).
            const t = action.target;
            if (t && t.kind === 'player' && t !== action.source && t.alive)
            {
                return [t];
            }
            return [];
        }
        default:
            throw new Error(`Unknown effect target '${targetSpec}'`);
    }
}

/** Formula evaluation context for an action (SPEC §3.5). */
export function formulaCtxFor(ctx, action, primaryTarget)
{
    const meta = action.meta || {};
    return {
        entities: {
            self: action.source || null,
            owner: action.owner || action.source || null,
            target: primaryTarget || action.target || null,
            enemy: primaryTarget || action.target || null,
            player: ctx.player || null,
            allEnemies: livingEnemies(ctx),
        },
        weaponDamage: weaponDamageBasis(ctx, action.source),
        cardId: action.card?.cardId,
        metricsBefore: meta.abilityBefore,
        manaSpent: meta.manaSpent || 0,
        staminaSpent: meta.staminaSpent || 0,
        evadeStackGain: evadeStackGain(ctx, action.source, action.card),
        energySpent: meta.energySpent != null ? meta.energySpent : 0,
        cardsPlayedThisTurn: ctx.player ? ctx.player.counters.cardsPlayedThisTurn : 0,
    };
}

function evalNum(ctx, action, value, dflt, target)
{
    if (value === undefined)
    {
        return dflt;
    }
    let v;
    if (typeof value === 'number')
    {
        v = Math.floor(value);
    }
    else if (isFormula(value))
    {
        v = evaluate(value, formulaCtxFor(ctx, action, target));
    }
    else
    {
        throw new Error(`Expected number or formula, got ${JSON.stringify(value)}`);
    }
    // Generic amount scaling (e.g. flaskPowerMult): rounded up per SPEC §5.4.
    const mult = action.meta && action.meta.amountMult;
    if (typeof mult === 'number' && mult !== 1)
    {
        v = Math.ceil(v * mult);
    }
    return v;
}

// The unfloored amount, for the one caller that multiplies before flooring
// (the heal under ctx.healMult). The generic amount scaling applies as above.
function evalRaw(ctx, action, value, dflt, target)
{
    if (value === undefined)
    {
        return dflt;
    }
    let v;
    if (typeof value === 'number')
    {
        v = value;
    }
    else if (isFormula(value))
    {
        v = evaluateRaw(value, formulaCtxFor(ctx, action, target));
    }
    else
    {
        throw new Error(`Expected number or formula, got ${JSON.stringify(value)}`);
    }
    const mult = action.meta && action.meta.amountMult;
    if (typeof mult === 'number' && mult !== 1)
    {
        v = Math.ceil(v * mult);
    }
    return v;
}

// ---------------------------------------------------------------------------
// executeAction — the queue interpreter body
// ---------------------------------------------------------------------------

/**
 * Reaction rules version 2: the Poise or Ward a completed card's own effect
 * dealt to a target, kept on its expansion group for Impact and Flux
 * (docs/combat-card-traits-contract.md, "Impact and Flux").
 */
function splitSmashPressure(ctx, action, target, row)
{
    if (
        ctx.combatExpansionVersion !== 2 || action.card?.combatProfile?.maneuver !== 'smash'
        || !['casting', 'spell'].includes(target.combatStance?.maneuver) || !row
    )
    {
        return false;
    }
    const group = action.meta.expansionGroup;
    const key = ctx.playerIdForEntity?.(target) || target.id;
    const done = group.smashPressureApplied ||= [];
    if (done.includes(key))
    {
        return true;
    }
    done.push(key);
    const total = row.contacts.filter(contact => contact.effect === 'impact').reduce(
        (n, contact) => n + Math.max(0, contact.pressure || 0),
        0,
    );
    const amount = Math.ceil(
        total
            * Matchups.stancePressureMultiplier(
                ctx,
                action.source,
                target,
                action.card,
                row?.receipt?.counterAttack,
            ),
    );
    const wardShare = stanceRulesFor(ctx).spellSmashWardShare;
    const [poise, ward] = allocateInteger(amount, [1 - wardShare, wardShare]);
    if (poise > 0)
    {
        const before = Math.max(0, target.poiseGuard || 0);
        dealPoiseDamage(ctx, target, poise, { carrier: action.card, source: action.source }); // a Smash: it may break a Defend target's last Poise
        trackOwnPressure(
            ctx,
            action,
            target,
            'poiseDealt',
            landedPoise(ctx, poise - (before - Math.max(0, target.poiseGuard || 0))),
        );
    }
    if (ward > 0)
    {
        const spent = Control.spendPersistentWard(ctx, target, ward, {
            sourceId: action.source?.id,
        });
        trackOwnPressure(ctx, action, target, 'wardDealt', spent.spent);
    }
    return true;
}

function trackOwnPressure(ctx, action, target, meter, amount)
{
    const group = action.meta?.expansionGroup;
    if (ctx.reactionRulesVersion !== 2 || !group || !target || !(amount > 0))
    {
        return;
    }
    const key = ctx.playerIdForEntity?.(target) || target.id;
    const pressure = group.ownPressure ||= {};
    const row = pressure[key] ||= {
        id: target.id,
        playerId: ctx.playerIdForEntity?.(target),
        poiseDealt: 0,
        wardDealt: 0,
    };
    row[meter] += amount;
}

export function executeAction(ctx, action)
{
    if (ctx.rangeState && ctx._abilityAction !== action)
    {
        const previous = ctx._abilityAction;
        ctx._abilityAction = action;
        try
        {
            return executeAction(ctx, action);
        }
        finally
        {
            if (previous)
            {
                ctx._abilityAction = previous;
            }
            else
            {
                delete ctx._abilityAction;
            }
        }
    }
    if (action.effect?.op === 'completeCombatAction')
    {
        Expanded.completeExpandedAction(ctx, action);
        return;
    }
    if (ctx.result)
    {
        return; // combat already decided; remaining actions fizzle
    }
    const sequence = action.meta?.expansionGroup?.contactSequence;
    if (
        sequence && action.meta.contactEffectFirst === false
        && sequence.gates[action.meta.contactEffectIndex] !== true
    )
    {
        return;
    }
    if (action.meta?.expansionGroup?.cancelled)
    {
        return;
    }
    if (
        ctx.players && action.source?.kind === 'enemy' && action.target?.kind === 'player'
        && !Expanded.expansionTargetPresent(ctx, action.target)
    )
    {
        return;
    }
    if (ctx.combatExpansionVersion === 2)
    {
        Expanded.beginExpandedAction(ctx, action.meta?.expansionGroup, action.source);
    }
    if (
        action.meta?.combatCounterReaction
        && (!action.source?.alive || action.meta.combatCounterInterrupted)
    )
    {
        return;
    }
    const eff = sequence && action.meta.contactEffectFirst === false
        ? { ...action.effect, if: undefined, oncePerTurn: undefined }
        : action.effect;

    // Budgeted escape hatch (SPEC §3.1(6)): { script: 'name', ...args }.
    if (typeof eff.script === 'string')
    {
        if (
            action.target && action.target.kind !== action.source?.kind
            && action.meta?.expansionGroup?.targets
                ?.[ctx.playerIdForEntity?.(action.target) || action.target.id]?.receipt?.avoided
        )
        {
            return;
        }
        const fn = ctx.registries.scripts[eff.script];
        if (typeof fn !== 'function')
        {
            throw new Error(`Unknown script '${eff.script}'`);
        }
        fn(ctx, action);
        return;
    }

    if (eff.if)
    {
        const pctx = {
            owner: action.owner || action.source,
            source: action.source,
            target: action.target,
            card: action.card,
            meta: action.meta,
        };
        if (!Triggers.evalPredicate(ctx, eff.if, pctx))
        {
            return;
        }
    }
    if (
        eff.oncePerTurn
        && !allowAbilityOnce(
            action.owner || action.source || ctx.player,
            eff.oncePerTurn,
            action.card,
            action.meta?.abilityEffectIndex ?? eff.op,
        )
    )
    {
        return;
    }
    if (sequence && action.meta.contactEffectFirst === true)
    {
        sequence.gates[action.meta.contactEffectIndex] = true;
    }

    const repeat = evalNum(ctx, action, eff.repeat, 1);
    const previous = ctx._abilityAction;
    ctx._abilityAction = action;
    try
    {
        for (let r = 0; r < repeat; r++)
        {
            if (action.meta)
            {
                action.meta.expansionExecutionRepeat = r;
            }
            runOpcode(ctx, action, eff);
            spendSilencedForEffect(ctx, action, eff);
            if (ctx.result || hasCardChoice(ctx))
            {
                return;
            }
        }
    }
    finally
    {
        if (previous)
        {
            ctx._abilityAction = previous;
        }
        else
        {
            delete ctx._abilityAction;
        }
    }
}

function spellAuthoredStatusBonus(ctx, action, authored)
{
    if (
        ctx.combatExpansionVersion !== 2 || !action.card
        || (!action.meta?.expansionGroup && !action.meta?.expansionAuthoredAction)
        || action.meta?.stanceEntry || !(authored > 0)
    )
    {
        return 0;
    }
    const stance = action.source?.combatStance;
    const eligible = ['casting', 'spell'].includes(stance?.maneuver)
        || stance?.maneuver === 'counter' && stance?.camp === 'spell';
    return eligible ? stanceRulesFor(ctx).spellStatusStacks : 0;
}

function plannedStatusTargets(ctx, action, eff)
{
    const refs = action.meta?.expansionTargets?.[action.meta.statusTargetCursor || 0];
    if (!refs)
    {
        return resolveTargets(ctx, action, eff.target);
    }
    action.meta.statusTargetCursor = (action.meta.statusTargetCursor || 0) + 1;
    return refs.map(ref => Expanded.expansionEntity(ctx, ref)).filter(entity =>
        Expanded.expansionTargetPresent(ctx, entity)
        && !action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(entity) || entity.id]
            ?.receipt?.avoided
    );
}

// Counter and Reflect stacks (owner 2026-10-31, SPEC §17) are host ops outside the portable opcode catalogue
// (engine/runtime/ops.json), so they dispatch here, not through runOpcode's switch. Returns true when it handled eff.op.
/** The authored status grant before target resistance: shared by a card preview and the landed opcode. */
export function ComputeStatusGrant(ctx, action, eff, target, base)
{
    const authored = base
        + (base > 0 && eff.status === 'evade' && !eff.noGainBonus
            ? GearGainBonus(target, 'evade')
            : 0);
    return FluxScale(
        ctx,
        action.source,
        action.card,
        authored + spellAuthoredStatusBonus(ctx, action, authored)
            + (action.meta?.abilityChargeBuildup || 0),
    );
}

/**
 * The Counter stacks one Counter play grants a holder, summed the way live play grants them: the card's own base grant (the synthetic
 * `gainCounterStacks` the armed Counter adds; 0 under the Block-as-stacks rule) plus every authored `gainCounterStacks` with an explicit
 * amount (the fx:counter upgrade), each given Mail's gain bonus unless it opts out. `effects` are the card's prepared effects and
 * `amountOf(effect)` reads an authored amount; the quote and the landed opcode below must agree.
 */
export function CounterStacksGranted(
    ctx,
    card,
    holder,
    effects = [],
    amountOf = effect => Number(effect.amount) || 0,
)
{
    if (!fixCoreEnabled(ctx))
    {
        return 0;
    }
    const bonus = GearGainBonus(holder, 'counter');
    const base = CounterStackGrant(ctx, card);
    let total = base > 0 ? base + bonus : 0;
    for (const effect of effects)
    {
        if (
            effect.op !== 'gainCounterStacks' || effect.amount === undefined
            || !['self', 'owner'].includes(effect.target)
        )
        {
            continue;
        }
        const gained = amountOf(effect);
        total += gained > 0 && !effect.noGainBonus ? gained + bonus : Math.max(0, gained);
    }
    return total;
}

function runGuardStackOpcode(ctx, action, eff)
{
    if (eff.op === 'gainCounterStacks')
    {
        if (!fixCoreEnabled(ctx))
        {
            return true; // Core 2 only (SPEC §17)
        }
        // A Counter card adds the Block it stands behind, after its own Block grant.
        // Owner 2026-11-15: under the card-stack rule the grant is the card's own 1..3 (CounterStackGrant), never the Block held.
        const grant = eff.amount === undefined ? CounterStackGrant(ctx, action.card) : 0;
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            const gained = eff.amount !== undefined
                ? evalNum(ctx, action, eff.amount, 0, t)
                : grant || t.block;
            gainCounterStacks(
                ctx,
                t,
                gained > 0 && !eff.noGainBonus ? gained + GearGainBonus(t, 'counter') : gained,
            );
        }
        return true;
    }
    if (eff.op === 'applyReflect')
    {
        if (!fixCoreEnabled(ctx))
        {
            return true;
        }
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            gainReflectStacks(ctx, t, evalNum(ctx, action, eff.amount, 1, t));
        }
        return true;
    }
    return false;
}

function gainPoiseOrWard(ctx, action, eff)
{
    if (configuredCombat(ctx))
    {
        if (eff.op === 'gainPoise' && configuredModule(ctx, 'defenses')?.include?.includes('poise'))
        {
            for (const t of resolveTargets(ctx, action, eff.target))
            {
                t.gameProfilePoise = (t.gameProfilePoise || 0)
                    + Math.max(0, evalNum(ctx, action, eff.amount, 0, t));
                ctx.emit('meterGuardGained', {
                    targetId: t.id,
                    meter: 'poise',
                    amount: t.gameProfilePoise,
                    total: t.gameProfilePoise,
                });
            }
        }
        return;
    }
    const meter = eff.op === 'gainPoise' ? 'poise' : 'ward';
    for (const t of resolveTargets(ctx, action, eff.target))
    {
        // The same amount the preview shows: the base plus the card's rating bonus (computeMeterGuardGain).
        if (ctx.combatExpansionVersion === 2 && meter === 'ward')
        {
            restoreExpandedWard(
                ctx,
                t,
                computeMeterGuardGain(ctx, t, evalNum(ctx, action, eff.amount, 0, t), action.card),
                { onceKey: eff.oncePerCombat },
            );
        }
        else
        {
            gainMeterGuard(ctx, t, meter, evalNum(ctx, action, eff.amount, 0, t), action.card);
        }
    }
    return;
}

function modifyOrMoveCards(ctx, action, eff)
{
    const resolved = eff.changes?.hideTurns && typeof eff.changes.hideTurns === 'object'
        ? {
            ...action,
            effect: {
                ...eff,
                changes: {
                    ...eff.changes,
                    hideTurns: Math.min(
                        10,
                        Math.max(1, evalNum(ctx, action, eff.changes.hideTurns, 1)),
                    ),
                },
            },
        }
        : action;
    moveCards(ctx, resolved, evalNum(ctx, action, eff.amount, 1));
    return;
}

export const OPCODE_HANDLERS = Object.freeze({
    grantRollMode: (ctx, action, eff) =>
    {
        if (ctx.combatExpansionVersion !== 2 || eff.roll !== 'evade')
        {
            throw new Error('Unsupported next-roll mode');
        }
        for (const target of resolveTargets(ctx, action, eff.target))
        {
            target.nextEvadeMode = { advantage: !!eff.advantage, disadvantage: !!eff.disadvantage };
        }
        return;
    },
    retain: (ctx, action, eff) =>
    {
        const owner = action.owner || action.source;
        const piles = ctx.players?.get(ctx.playerIdForEntity?.(owner))?.piles || ctx.piles;
        owner.combatRetainedCards ||= [];
        for (
            const card of piles.hand.filter(card =>
                !owner.combatRetainedCards.includes(card.instanceId)
            ).slice(0, evalNum(ctx, action, eff.amount, 0))
        )
        {
            owner.combatRetainedCards.push(card.instanceId);
        }
        return;
    },
    damage: (ctx, action, eff) =>
    {
        action.meta ||= {};
        // hits may legitimately evaluate to 0 (X-cost at 0 energy whiffs, StS-style).
        const hits = Math.max(0, evalNum(ctx, action, eff.hits, 1));
        const attackTags = attackTagsFor(action, eff, ctx.registries);
        // Every queued effect of a committed card shares its carrier budget.
        // Effect metadata is copied for charges/indices and cannot own that budget.
        const combatRiderTargets = action.card?.combatRiderTargets
            || action.meta?.combatRiderTargets || [];
        if (action.meta)
        {
            action.meta.combatRiderTargets = combatRiderTargets;
        }
        for (let h = 0; h < hits; h++)
        {
            if (ctx.rangeState)
            {
                action.meta.rangeHitIndex = h;
            }
            // Re-resolve per hit so randomEnemy splits across enemies and per-hit
            // triggers (e.g. stance-applied build-up) see live state.
            const plannedIndex = action.meta?.expansionCursor || 0;
            const plannedContacts = action.meta?.expansionContacts?.[plannedIndex];
            if (plannedContacts)
            {
                action.meta.expansionCursor = (action.meta.expansionCursor || 0) + 1;
            }
            // Self damage has an accepted target in the seeded plan but does not
            // create a hostile contact/reaction against its own caster. Preserve
            // that target without reviving conditional effects the plan rejected.
            const plannedSelf = plannedContacts
                ? (action.meta.expansionTargets?.[plannedIndex] || [])
                    .map(ref => Expanded.expansionEntity(ctx, ref)).filter(entity =>
                        entity === action.source
                    )
                : [];
            let targets = plannedContacts
                ? [...new Set([
                    ...plannedContacts.map(contact => Expanded.expansionEntity(ctx, contact))
                        .filter(Boolean),
                    ...plannedSelf,
                ])]
                : resolveTargets(ctx, action, eff.target);
            if (eff.target === 'allEnemies' && action.card?.targetLimit !== undefined)
            {
                targets = targets.slice(
                    0,
                    Math.max(0, evalNum(ctx, action, action.card.targetLimit, targets.length)),
                );
            }
            const singleTarget = targets.length === 1 && eff.target !== 'allEnemies';
            targets = ElementTargets(
                ctx,
                action.source,
                eff,
                Expanded.effectCarrier(action.card, eff),
                targets,
            ); // element identity (W25): a fire card reaches every enemy
            const spread = singleTarget && targets.length > 1;
            for (const t of targets)
            {
                if (!Expanded.expansionTargetPresent(ctx, t))
                {
                    continue;
                }
                const bonus = (action.meta?.abilityChargeDamageEffect || 0)
                    + (h === 0 && t === targets[0] ? action.meta?.abilityChargeDamage || 0 : 0);
                const base = evalNum(ctx, action, eff.amount, 0, t) + bonus;
                const carrier = {
                    ...Expanded.effectCarrier(action.card, eff),
                    ...(eff.attack ? { attack: eff.attack } : {}),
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
                if (action.card?.rangeLineage)
                {
                    carrier.rangeContactId = RangeLineage.inheritedContactId(ctx, action, t);
                }
                if (singleTarget)
                {
                    carrier.elementSpread = spread; // fire's spread is decided once for the whole op
                }
                if (spread && t !== targets[0])
                {
                    delete carrier.rangePlan;
                    delete carrier.rangeContactId;
                } // fire's spread: the other enemies were not in the card's range plan; the live band decides
                if (plannedContacts)
                {
                    const contact = plannedContacts.find(row =>
                        Expanded.expansionEntity(ctx, row) === t
                    );
                    if (contact)
                    {
                        carrier.expansionGroup = action.meta.expansionGroup;
                        carrier.expansionContact = {
                            index: contact.index,
                            receipt: action.meta.expansionGroup.targets[contact.key].receipt,
                        };
                        const serial = action.meta.expansionGroup.manualCounterSerials
                            ?.[ctx.playerIdForEntity?.(t) || 'player'];
                        if (serial)
                        {
                            carrier.manualCounterSerial = serial;
                        }
                        if (contact.crit)
                        {
                            carrier.critMultiplier = contact.crit;
                        }
                    }
                }
                if (Array.isArray(carrier.appliedStatusEffects))
                {
                    carrier.appliedStatuses = carrier.appliedStatusEffects
                        .filter(effect =>
                            !['self', 'owner', 'ally'].includes(effect.target)
                            && (!effect.if
                                || Triggers.evalPredicate(ctx, effect.if, { ...action, target: t }))
                        )
                        .map(effect => effect.status);
                }
                const hpBefore = t.hp, eventStart = ctx.eventLog?.length || 0;
                // A skill feat's critical hit (SPEC §13.4o), rolled per hit and target.
                const crit = plannedContacts
                    ? 0
                    : rollCrit(ctx, action.source, attackTags, {
                        targetId: t.id,
                        target: t,
                        cardId: carrier?.cardId,
                    });
                if (crit)
                {
                    carrier.critMultiplier = crit;
                }
                dealElementalHit(
                    ctx,
                    action.source,
                    t,
                    base,
                    carrier,
                    (from, to, amount) =>
                        applyAttackDamage(ctx, from, to, amount, attackTags, carrier),
                    (to, amount) =>
                        applyLoseHp(ctx, to, amount, 'lightning backlash', {
                            targetStatusesBefore: structuredClone(to.statuses || {}),
                            sourceId: to.id,
                        }),
                ); // lightning, Bedrock, Damp (SPEC 4.7)
                // Element identity (W25): a lightning hit on one target also chains to one other enemy at half the hit (same door as the first hit).
                if (singleTarget)
                {
                    ElementChain(
                        ctx,
                        action.source,
                        t,
                        carrier,
                        (from, to, chained) =>
                            applyAttackDamage(ctx, from, to, base, attackTags, chained),
                        (ctx.eventLog || []).slice(eventStart).some(event =>
                            event.type === 'damageDealt' && event.targetId === t.id && !event.evaded
                        ),
                    );
                }
                if (h === 0 && t === targets[0] && t.alive && action.meta?.abilityChargeBreak)
                {
                    dealPoiseDamage(ctx, t, action.meta.abilityChargeBreak, {
                        cause: 'charge:break',
                    });
                }
                // Owner, 2026-11-14 (Wave 2.5): a Sweep also strikes every other enemy in range at half this hit's damage (a card that already strikes everyone needs none).
                if (configuredCombat(ctx) && targets.length === 1 && eff.target !== 'allEnemies')
                {
                    for (
                        const other of SweepSplashTargets(
                            ctx,
                            action.source,
                            t,
                            carrier,
                            splashSide(ctx, t),
                        )
                    )
                    {
                        applyAttackDamage(
                            ctx,
                            action.source,
                            other,
                            base,
                            attackTags,
                            SplashCarrier(ctx, action.source, carrier),
                        );
                    }
                }
                // An enemy blow that draws blood rocks the player by
                // balance.poise.playerImpactPerHit — the one impact the shipped
                // fight has (plan phase 8, SPEC §13.4k).
                if (
                    !configuredCombat(ctx) && !carrier.combatReaction && t.kind === 'player'
                    && action.source && action.source.kind === 'enemy' && t.alive && t.hp < hpBefore
                )
                {
                    const perHit = ((ctx.registries.balance || {}).poise || {}).playerImpactPerHit;
                    if (Number.isInteger(perHit) && perHit > 0)
                    {
                        dealPoiseDamage(ctx, t, perHit);
                        ctx.emit('impactDealt', {
                            sourceId: action.source.id,
                            targetId: t.id,
                            amount: perHit,
                            ...(t.poiseMeter
                                ? {
                                    poiseMeter: {
                                        value: t.poiseMeter.value,
                                        max: t.poiseMeter.max,
                                    },
                                }
                                : {}),
                            ...(ctx.playerIdForEntity
                                ? { targetPlayerId: ctx.playerIdForEntity(t) }
                                : {}),
                        });
                    }
                }
            }
        }
        return;
    },
    block: (ctx, action, eff) =>
    {
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            const base = evalNum(ctx, action, eff.amount, 0, t);
            // Stance entry and restoration already own their lane and exact budget.
            if (
                action.card?.proposalProtectionFloor
                || ctx.combatExpansionVersion === 2
                    && (action.meta?.stanceEntry || action.meta?.stanceRestore)
            )
            {
                gainBlockAmount(ctx, t, Math.max(0, Math.floor(base)), {
                    ...action.card,
                    cardId: null,
                    syntheticDefense: true,
                }, false);
            }
            else
            {
                gainBlock(ctx, t, base + (action.meta?.abilityChargeBlock || 0), action.card);
            }
        }
        return;
    },
    gainBarrier: (ctx, action, eff) =>
    {
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            const base = evalNum(ctx, action, eff.amount, 0, t);
            if (
                action.card?.proposalProtectionFloor
                || ctx.combatExpansionVersion === 2
                    && (action.meta?.stanceEntry || action.meta?.stanceRestore)
            )
            {
                gainBarrierAmount(ctx, t, Math.max(0, Math.floor(base)), action.card);
            }
            else
            {
                gainBarrier(ctx, t, base + (action.meta?.abilityChargeBlock || 0), action.card);
            }
        }
        return;
    },
    wardDamage: (ctx, action, eff) =>
    {
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            const row = action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(t) || t.id];
            if (row?.receipt?.avoided)
            {
                continue;
            }
            if (splitSmashPressure(ctx, action, t, row))
            {
                continue;
            }
            // Ward off (ward.enabled:false): Ward damage drains Poise instead, with the multipliers the Ward path applies.
            if (fixCoreWardDisabled(ctx) && t.persistentPoise)
            {
                const drained = drainFixCorePoise(
                    ctx,
                    action.source,
                    t,
                    evalNum(ctx, action, eff.amount, 0, t)
                        * (ctx.combatExpansionVersion === 2
                            ? Matchups.stancePressureMultiplier(
                                ctx,
                                action.source,
                                t,
                                action.card,
                                row?.receipt?.counterAttack,
                            )
                            : 1)
                        * (!action.card?.combatWardEdgeApplied
                                && action.card?.combatProfile?.camp === 'spell'
                                && action.card?.combatProfile?.damageType === 'piercing'
                            ? 1.25
                            : 1),
                    // The card decides the Defend floor (its magic and Smash rules); only Poise damage with no card at all is treated as physical.
                    action.card,
                    row?.receipt?.blockBefore,
                );
                // Same bookkeeping as the Ward path, recorded as the Poise pressure it now is.
                trackOwnPressure(ctx, action, t, 'poiseDealt', drained);
                creditKnowledgeImpact(ctx, t, drained);
                continue;
            }
            const spent = Control.spendPersistentWard(
                ctx,
                t,
                evalNum(ctx, action, eff.amount, 0, t) * (ctx.combatExpansionVersion === 2
                    ? Matchups.stancePressureMultiplier(
                        ctx,
                        action.source,
                        t,
                        action.card,
                        row?.receipt?.counterAttack,
                    )
                    : 1)
                    * (!action.card?.combatWardEdgeApplied
                            && action.card?.combatProfile?.camp === 'spell'
                            && action.card?.combatProfile?.damageType === 'piercing'
                        ? 1.25
                        : 1),
                { sourceId: action.source?.id },
            );
            trackOwnPressure(ctx, action, t, 'wardDealt', spent.spent);
            creditKnowledgeImpact(ctx, t, spent.spent);
        }
        return;
    },
    buildup: (ctx, action, eff) =>
    {
        for (const t of plannedStatusTargets(ctx, action, eff))
        {
            if (
                eff.chance !== undefined
                && !Control.rollStatusChance(ctx, eff.chance, {
                    advantage: eff.advantage,
                    disadvantage: eff.disadvantage,
                    stream: 'statusPressure',
                    event: { status: eff.status, targetId: t.id, sourceId: action.source?.id },
                }).success
            )
            {
                continue;
            }
            const authored = evalNum(ctx, action, eff.amount, 0, t);
            const cinder = ctx.combatExpansionVersion === 2 && action.source
                ? Blight.ashenBlightSpellBuildup(ctx, action.source, {
                    cycleKey: String(action.source.combatOwnerCycle || 0),
                    school: action.card?.combatProfile?.school,
                    buildups: [{ status: eff.status, amount: authored }],
                })
                : null;
            const pressure = Control.applyStatusPressure(
                ctx,
                t,
                eff.status,
                authored + spellAuthoredStatusBonus(ctx, action, authored) + (cinder?.amount || 0)
                    + (action.meta?.abilityChargeBuildup || 0),
                action.source,
                {
                    camp: eff.camp || action.card?.combatProfile?.camp,
                    actionKey: action.meta?.expansionGroup?.key
                        || `${ctx.turn}:${action.card?.instanceId || 'effect'}`,
                    recoveryProfile: eff.recoveryProfile,
                    traits: eff.traits,
                },
            );
            const row = action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(t) || t.id];
            if (row?.receipt)
            {
                Matchups.recordTacticalStatus(row.receipt, pressure);
            }
        }
        return;
    },
    gainPoise: gainPoiseOrWard,
    gainWard: gainPoiseOrWard,
    // Poise is refilled (never guarded by this op): the twin of gainWard's restore.
    restorePoise: (ctx, action, eff) =>
    {
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            if (ctx.combatExpansionVersion !== 2 || !t.persistentPoise)
            {
                continue;
            }
            syncPoiseMaximum(ctx, t);
            Control.restorePersistentPoise(ctx, t, evalNum(ctx, action, eff.amount, 0, t), {
                onceKey: eff.oncePerCombat,
                source: 'card',
            });
        }
        return;
    },
    moveEngagement: (ctx, action, eff) =>
    {
        Engagement.executeEngagementMovement(ctx, action);
        return;
    },
    swapRows: (ctx, action) =>
    {
        SwapEnemyRows(ctx, action.target);
        return;
    }, // rows (W25-BANDS rule 7)
    pullEnemy: (ctx, action) =>
    {
        PullEnemy(ctx, action.target);
        return;
    }, // Gale Pull (owner 2026-11-18 section 22)
    dodgeRoll: (ctx, action, eff) =>
    {
        if (configuredCombat(ctx))
        {
            if (configuredModule(ctx, 'stances')?.include?.includes('defend'))
            {
                action.source.combatStance = { maneuver: 'defend', camp: 'physical' };
            }
            return;
        }
        if (ctx.combatExpansionVersion === 2)
        {
            Matchups.prepareCombatEvade(
                ctx,
                action.source,
                action.card?.combatProfile?.evade || {},
            );
            return;
        }
        // The dodge (framework contract: Weight Class and Dodge Roll). Player
        // only — the class, Dexterity and the die live on the player's side of
        // the board. The engine rolls on its own stream; the framework decides
        // the check, the difficulty and the temporary guard, which lands as
        // Block through the same door every block does.
        const p = ctx.player;
        if (!action.source || action.source.id !== p.id)
        {
            return;
        }
        const roll = ctx.rng.int('misc', 1, ctx.registries.framework.dodgeDie());
        // No sheet reads as no Dexterity term (framework weight.js), never as
        // a number from the retired d20 scale.
        const dexterity = ctx.attributes ? ctx.attributes.dexterity : undefined;
        const stance = playerWeightClass(ctx);
        // The run's creation mode picks the Dexterity centre, so a sheet from an
        // older scale keeps its dodge (mechanics.dodgeRoll.dexterityCentreByMode).
        const attributeMode = ctx.attributeMode || undefined;
        const receipt = ctx.registries.framework.dodgeRoll({
            roll,
            dexterity,
            attributeMode,
            weightClass: stance.weightClass,
        });
        ctx.emit('dodgeRolled', {
            ...(ctx.playerIdForEntity ? { sourcePlayerId: ctx.playerIdForEntity(p) } : {}),
            sourceId: p.id,
            roll,
            check: receipt.check,
            difficulty: receipt.difficulty,
            success: receipt.success,
            temporaryGuard: receipt.temporaryGuard,
            weightClass: stance.weightClass.id,
        });
        if (receipt.success && receipt.temporaryGuard > 0)
        {
            gainBlock(ctx, p, receipt.temporaryGuard);
        }
        return;
    },
    applyStatus: (ctx, action, eff) =>
    {
        for (const t of plannedStatusTargets(ctx, action, eff))
        {
            const stacks = ComputeStatusGrant(
                ctx,
                action,
                eff,
                t,
                evalNum(ctx, action, eff.stacks, 1, t),
            );
            const held = t.statuses?.[eff.status]?.stacks || 0;
            statuses.applyStatus(ctx, t, eff.status, stacks, action.source, {
                tags: [...(eff.tags || []), ...(action.card?.cardTags || action.card?.tags || [])],
            });
            // `thisTurn` (a card upgrade's temporary stat boost): the stacks leave again at the end of the owner's turn (statuses.ClearTurnBoosts).
            // `turnBoostBases` is what the owner holds apart from the boost; a permanent gain of the same status while boosted raises it.
            if (eff.thisTurn === true)
            {
                t.turnBoosts ||= {};
                t.turnBoostBases ||= {};
                if (!(eff.status in t.turnBoosts))
                {
                    t.turnBoostBases[eff.status] = held;
                }
                t.turnBoosts[eff.status] = (t.turnBoosts[eff.status] || 0) + stacks;
            }
            else if (
                t.turnBoosts?.[eff.status] !== undefined
                && t.turnBoostBases?.[eff.status] !== undefined
            )
            {
                t.turnBoostBases[eff.status] += Math.max(
                    0,
                    (t.statuses?.[eff.status]?.stacks || 0) - held,
                );
            }
            proposalThreshold(ctx, t);
            if (ctx.combatExpansionVersion === 2)
            {
                const row = action.meta?.expansionGroup
                    ?.targets[ctx.playerIdForEntity?.(t) || t.id];
                if (row?.receipt)
                {
                    Matchups.recordTacticalStatus(row.receipt, { accepted: stacks });
                }
                if (eff.status === 'grounded')
                {
                    Control.groundStatusPressure(ctx, t);
                }
            }
        }
        return;
    },
    // A live attribute change (W25-L): +/- `amount` to one attribute for the rest of the fight, or until the end of the owner's turn with
    // `thisTurn`; everything derived from it follows at once (engine/liveStats.js) and returns when the fight ends.
    changeAttribute: (ctx, action, eff) =>
    {
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            ChangeAttribute(
                ctx,
                t,
                eff.attribute,
                Math.trunc(evalNum(ctx, action, eff.amount, 0, t)),
                { thisTurn: eff.thisTurn === true },
            );
        }
        return;
    },
    removeStatus: (ctx, action, eff) =>
    {
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            statuses.removeStatus(ctx, t, eff.status, {
                reason: 'consumed',
                ...(eff.amount !== undefined
                    ? { amount: Math.max(0, evalNum(ctx, action, eff.amount, 0, t)) }
                    : {}),
            });
            trimCombatStances(ctx, t);
        }
        return;
    },
    grantCardCharge: (ctx, action, eff) =>
    {
        for (const target of resolveTargets(ctx, action, eff.target))
        {
            const charge = { ...eff };
            for (const field of ['damage', 'manaDiscount', 'block', 'heal', 'break', 'buildup'])
            {
                if (eff[field] !== undefined)
                {
                    charge[field] = Math.max(0, evalNum(ctx, action, eff[field], 0, target));
                }
            }
            grantAbilityCharge(target, charge);
        }
        return;
    },
    castLinkedSpell: (ctx, action, eff) =>
    {
        if ((action.meta?.linkedDepth || 0) >= 8)
        {
            throw new Error('Linked spell recursion exceeds bound');
        }
        const linked = ctx.registries.cards.get(eff.card);
        for (const effect of linked.effects || [])
        {
            ctx.enqueue({
                ...action,
                effect,
                card: { ...action.card, ...linked, cardId: linked.id },
                meta: { ...action.meta, linkedDepth: (action.meta?.linkedDepth || 0) + 1 },
            });
        }
        return;
    },
    addBurden: (ctx, action, eff) =>
    {
        for (const enemy of resolveTargets(ctx, action, eff.target))
        {
            if (enemy.kind !== 'enemy')
            {
                throw new Error('Burden targets enemies only');
            }
            addEnemyBurden(
                ctx,
                enemy,
                eff.card,
                evalNum(ctx, action, eff.count, 1),
                eff.pile || 'draw',
            );
        }
        return;
    },
    revealIntent: (ctx, action, eff) =>
    {
        for (const enemy of resolveTargets(ctx, action, eff.target))
        {
            if (enemy.kind !== 'enemy')
            {
                continue;
            }
            const until = ctx.turn + Math.max(1, Math.min(10, evalNum(ctx, action, eff.amount, 1)));
            const owner = action.owner || action.source;
            const ownerId = typeof owner === 'string'
                ? owner
                : ctx.playerIdForEntity?.(owner) || owner?.id || ctx.playerKey;
            if (!ownerId)
            {
                throw new Error('Read Intent requires an owning player');
            }
            enemy.proposalIntentRevealedUntilByOwner ||= {};
            enemy.proposalIntentRevealedUntilByOwner[ownerId] = until;
            ctx.emit('intentRevealed', { targetId: enemy.id, ownerId, until });
        }
        return;
    },
    modifyCards: modifyOrMoveCards,
    moveCards: modifyOrMoveCards,
    draw: (ctx, action, eff) =>
    {
        const amount = Math.max(0, evalNum(ctx, action, eff.amount, 1));
        if (ctx.drawCardsFor)
        {
            ctx.drawCardsFor(action.owner || action.source, amount);
        }
        else
        {
            drawCards(ctx, amount);
        }
        return;
    },
    discard: (ctx, action, eff) =>
    {
        const n = Math.max(0, evalNum(ctx, action, eff.amount, 1));
        if (eff.choose)
        {
            requestAbilityDiscard(ctx, action, n);
            return;
        }
        discardFromHand(ctx, n, { random: !!eff.random });
        return;
    },
    exhaust: (ctx, action, eff) =>
    {
        const n = Math.max(0, evalNum(ctx, action, eff.amount, 1));
        for (let i = 0; i < n && ctx.piles.hand.length > 0; i++)
        {
            const idx = eff.random
                ? Math.floor(ctx.rng.float('misc') * ctx.piles.hand.length)
                : ctx.piles.hand.length - 1;
            const card = ctx.piles.hand.splice(idx, 1)[0];
            ctx.piles.exhaust.push(card);
            ctx.emit('cardExhausted', {
                cardInstanceId: card.instanceId,
                cardId: card.cardId,
                reason: 'effect',
            });
        }
        return;
    },
    addCard: (ctx, action, eff) =>
    {
        ctx.registries.cards.get(eff.card); // throws on dangling id
        const count = Math.max(1, evalNum(ctx, action, eff.count, 1));
        const pileName = eff.pile || 'discard';
        for (let i = 0; i < count; i++)
        {
            const inst = { instanceId: ctx.nextInstanceId(), cardId: eff.card, upgraded: false };
            const pile = ctx.piles[pileName];
            if (!pile)
            {
                throw new Error(`Unknown pile '${pileName}'`);
            }
            if (pileName === 'hand' && pile.length >= ctx.handMax)
            {
                ctx.piles.discard.push(inst);
                ctx.emit('cardDiscarded', {
                    cardInstanceId: inst.instanceId,
                    cardId: inst.cardId,
                    reason: 'handFull',
                });
                continue;
            }
            const position = eff.position || 'random';
            if (position === 'top')
            {
                pile.unshift(inst);
            }
            else if (position === 'bottom')
            {
                pile.push(inst);
            }
            else
            {
                pile.splice(Math.floor(ctx.rng.float('shuffle') * (pile.length + 1)), 0, inst);
            }
        }
        return;
    },
    gainEnergy: (ctx, action, eff) =>
    {
        // `funded` is the part that already paid the card's own price (owner, 2026-10-13: restores break even).
        const n = Math.max(0, evalNum(ctx, action, eff.amount, 1) - (Number(eff.funded) || 0));
        ctx.player.energy += n;
        ctx.emit('energyGained', { amount: n });
        return;
    },
    restoreStamina: (ctx, action, eff) =>
    {
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            const amount = Math.max(
                0,
                Math.min(
                    t.maxStamina - t.stamina,
                    Math.max(0, evalNum(ctx, action, eff.amount, 1)),
                ),
            );
            t.stamina += amount;
            ctx.emit('staminaRecovered', {
                targetId: t.id,
                amount,
                reason: 'effect',
                ...seatOf(ctx, t),
            });
        }
        return;
    },
    restoreMana: (ctx, action, eff) =>
    {
        // BY an amount, or TO a floor (plan phase 7's floorOrFull rest): a pool
        // under the floor rises to it; one already at or above it fills.
        const toFloor = eff.toFloorPct !== undefined;
        // `funded` is the part that already paid the card's own price (owner, 2026-10-13: restores break even).
        const n = toFloor
            ? 0
            : Math.max(0, evalNum(ctx, action, eff.amount, 1) - (Number(eff.funded) || 0));
        const pct = toFloor ? Math.max(0, evalNum(ctx, action, eff.toFloorPct, 0)) : 0;
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            const before = t.mana;
            if (toFloor)
            {
                const floor = Math.min(t.maxMana, Math.floor((t.maxMana * pct) / 100));
                t.mana = before >= floor ? t.maxMana : floor;
            }
            else
            {
                t.mana = Math.min(t.maxMana, t.mana + n);
            }
            ctx.emit('manaRestored', {
                targetId: t.id,
                amount: t.mana - before,
                ...seatOf(ctx, t),
            });
        }
        return;
    },
    loseHp: (ctx, action, eff) =>
    {
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            // `cause` labels the hpLost event (e.g. 'proc:bleed') so the damage
            // record can attribute the loss — display + instruments read it.
            let amount = Math.max(0, evalNum(ctx, action, eff.amount, 0, t));
            // Enemy weaknesses (SPEC 5.3): a burn or venom tick (its stacks formula) and a bleed or frost burst (its proc cause) hit a weak enemy harder.
            const tickStatus = eff.amount?.f === 'stacks'
                ? eff.amount.status
                : String(eff.cause || '').startsWith('proc:')
                ? eff.cause.slice(5)
                : null;
            const tickMultiplier = tickStatus && amount > 0
                ? weaknessTickMultiplier(ctx, t, tickStatus)
                : 1;
            if (tickMultiplier !== 1)
            {
                amount = Math.floor(amount * tickMultiplier);
                ctx.emit('weaknessTriggered', {
                    targetId: t.id,
                    to: tickStatus,
                    effect: 'tick',
                    amount: Math.round((tickMultiplier - 1) * 100),
                });
            }
            if (eff.nonlethal && amount >= t.hp)
            {
                throw new Error('Not enough HP for a nonlethal offering');
            }
            applyLoseHp(
                ctx,
                t,
                amount,
                eff.cause || 'effect',
                action.meta?.killReceipt
                    || {
                        targetStatusesBefore: structuredClone(t.statuses || {}),
                        sourceId: action.source?.id,
                        ...(ctx.playerIdForEntity
                            ? { sourcePlayerId: ctx.playerIdForEntity(action.source) }
                            : {}),
                    },
            );
            if (eff.offering && amount > 0)
            {
                recordAbilityOffering(t, amount);
                ctx.emit('hpOfferingPaid', {
                    amount,
                    cost: amount,
                    sourceId: t.id,
                    targetId: t.id,
                    ...(ctx.playerIdForEntity
                        ? {
                            sourcePlayerId: ctx.playerIdForEntity(t),
                            playerId: ctx.playerIdForEntity(t),
                        }
                        : {}),
                });
            }
        }
        return;
    },
    heal: (ctx, action, eff) =>
    {
        // `ctx.healMult` is the run-level door's (createRunContext): a rest's
        // heal scaled by the custom mod and the restHealMult passive. A fight
        // never sets it and reads 1. Under a multiplier the amount is floored
        // ONCE, after it — a percentage of max HP floored first and again after
        // the multiplier would heal less than the single-floor rule it replaces
        // (the review of #1195: 50 × 35% × 1.15 is 20, not 19).
        const mult = typeof ctx.healMult === 'number' ? ctx.healMult : 1;
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            const base = eff.ashenBlightBaseAmount ?? eff.amount;
            const nominal = evalRaw(ctx, action, base, 0, t);
            const percentage = ctx.combatExpansionVersion === 2 && nominal > 0
                ? (ctx.restorationModifierPercent?.(t, 'hp') || 0) + (eff.ashenBlightBonusPct || 0)
                : 0;
            const amount = Math.max(0, Math.floor(nominal * mult * (1 + percentage / 100)));
            const healing = proposalHealingPlan(
                ctx,
                t,
                Math.floor(
                    (amount
                        + Ratings.cardRatingBonus(ctx, action.source, action.card, 'heal', amount)
                        + (action.meta?.abilityChargeHeal || 0))
                        * stanceEffectiveness(ctx, action.source, action.card)
                        * FluxMultiplier(ctx, action.source, action.card),
                ),
                eff.damageType || action.card || {},
            );
            if (healing.damage)
            {
                applyLoseHp(ctx, t, healing.damage, 'healingInversion');
            }
            applyHeal(ctx, t, healing.healing);
        }
        return;
    },
    shuffleDiscardIntoDraw: (ctx, action, eff) =>
    {
        reshuffleDiscardIntoDraw(ctx);
        return;
    },
    enterStance: (ctx, action, eff) =>
    {
        // A chosen stance (Warrior's Vow) is the play intent's pick, validated
        // before the card was paid for (model/cardChoices.js) and carried on meta.
        const stanceId = eff.choose ? action.meta && action.meta.choice : eff.stance;
        if (eff.maneuver || eff.choose === 'maneuver')
        {
            const maneuver = eff.maneuver || stanceId;
            if (!MANEUVERS.includes(maneuver))
            {
                throw new Error('Choose a valid maneuver');
            }
            for (const entity of resolveTargets(ctx, action, eff.target || 'self'))
            {
                // The pick, not the card's own maneuver, is the stance the figure ends in. Already there (a Defend pick on a card
                // that resolved in Defend): nothing to change, so the per-card Defend restore does not run twice. A different pick
                // keeps the entry grant of the stance entered: choosing the stance is the card's point (numbers as on dev).
                if (
                    stanceOf(entity.combatStance)?.maneuver
                    === (maneuver === 'prepared' ? 'casting' : maneuver)
                )
                {
                    continue;
                }
                const carrier = {
                    ...action.card,
                    combatProfile: {
                        ...action.card?.combatProfile,
                        maneuver,
                        stanceTrigger: true,
                        range: action.card?.combatProfile?.range || 'melee',
                        camp: action.card?.combatProfile?.camp || 'physical',
                    },
                    stanceFromEffect: true,
                };
                Matchups.setCombatStance(ctx, entity, carrier);
            }
            return;
        }
        // BOUNDARY (#1449 review, Codex P2): only a played card supplies a
        // choice. The validator checks `choose` wherever enterStance may appear
        // (stance onEnter, status hooks, enemy moves...), but no shipped row
        // outside Warrior's Vow's card effects uses it. Such a row resolves
        // here with no pick and fails loudly rather than entering a guessed
        // stance (tests/warriors-vow.test.mjs pins the throw).
        if (eff.choose && stanceId == null)
        {
            throw new Error(
                `enterStance choose '${eff.choose}' needs a play choice; only a played card supplies one`,
            );
        }
        const def = ctx.registries.stances.get(stanceId);
        // Entering a stance by card is a real stance change: the Core combat stance follows the stance row's maneuver
        // (the same setter a maneuver card uses), so the sprite, icon, benefits and matchups all read it.
        const followCombatStance = () =>
        {
            if (!def.maneuver)
            {
                return;
            }
            // Already in that stance (the card's own maneuver put the figure there): nothing to change, and the setter's
            // per-accepted-card Defend restore must not run a second time.
            if (stanceOf(ctx.player.combatStance)?.maneuver === def.maneuver)
            {
                return;
            }
            const carrier = {
                ...action.card,
                combatProfile: {
                    ...action.card?.combatProfile,
                    maneuver: def.maneuver,
                    stanceTrigger: true,
                    range: action.card?.combatProfile?.range || 'melee',
                    camp: action.card?.combatProfile?.camp || 'physical',
                },
                // A registry stance entry pays no maneuver entry grant (the card does not show one): only the stance changes.
                registryStanceEntry: true,
                stanceFromEffect: true,
            };
            Matchups.setCombatStance(ctx, ctx.player, carrier);
        };
        if (ctx.player.stanceId === stanceId)
        {
            followCombatStance();
            return;
        } // already in it: no registry change (StS)
        if (ctx.player.stanceId)
        {
            ctx.emit('stanceExited', { stance: ctx.player.stanceId });
        }
        ctx.player.stanceId = stanceId;
        ctx.emit('stanceEntered', { stance: stanceId, playerId: ctx.playerKey || ctx.player.id });
        followCombatStance();
        for (const onEnter of def.onEnter || [])
        {
            ctx.enqueue({
                effect: onEnter,
                source: ctx.player,
                owner: ctx.player,
                target: action.target,
                meta: action.meta,
            });
        }
        return;
    },
    poiseDamage: (ctx, action, eff) =>
    {
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            const row = action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(t) || t.id];
            if (row?.receipt?.avoided)
            {
                continue;
            }
            if (splitSmashPressure(ctx, action, t, row))
            {
                continue;
            }
            const multiplier = Matchups.matchupPoiseMultiplier(ctx, action.source, t, action.card);
            const authored = evalNum(ctx, action, eff.amount, 0, t);
            const bonus = ctx.combatExpansionVersion === 2
                ? Blight.ashenBlightMartialPoise(ctx, action.source, {
                    cycleKey: String(action.source?.combatOwnerCycle || 0),
                    camp: action.card?.combatProfile?.camp,
                    authoredPoise: authored,
                })
                : 0;
            // A Core 2 Counter return carries its advantage in the return itself (SPEC §17): its Poise is delivered as computed.
            const amount = fixCoreEnabled(ctx) && action.card?.counterReturnAttack
                ? Math.max(0, Math.floor(authored))
                : Math.ceil(
                    (authored + bonus) * multiplier * (ctx.combatExpansionVersion === 2
                        ? Matchups.stancePressureMultiplier(
                            ctx,
                            action.source,
                            t,
                            action.card,
                            row?.receipt?.counterAttack,
                        )
                        : 1),
                );
            // Impact doubles only the Poise that passed the target's Poise guard.
            const guardBefore = Number.isFinite(t?.poiseGuard)
                ? Math.max(0, Math.floor(t.poiseGuard))
                : 0;
            // Block at the hit: the card's own (its action receipt), or for a trigger on a landed hit (a relic: the Forsaken Medallion) that hit's damageDealt.
            const hit = action.meta?.event?.targetId === t.id
                    && Number.isFinite(action.meta.event.blockRemaining)
                ? action.meta.event
                : null;
            const blockAtHit = row?.receipt?.blockBefore
                ?? (hit ? (hit.blocked || 0) + hit.blockRemaining : 0);
            dealPoiseDamage(ctx, t, amount, {
                knowledgeMatchup: multiplier > 1,
                carrier: action.card,
                source: action.source,
                blockAtHit,
            });
            const guardAfter = Number.isFinite(t?.poiseGuard)
                ? Math.max(0, Math.floor(t.poiseGuard))
                : 0;
            trackOwnPressure(
                ctx,
                action,
                t,
                'poiseDealt',
                landedPoise(ctx, amount - (guardBefore - guardAfter)),
            );
        }
        return;
    },
    stagger: (ctx, action, eff) =>
    {
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            const origin = action.meta?.triggeredBy
                ?? (action.card?.cardId
                    ? { kind: 'card', id: action.card.cardId, ownerId: action.source?.id }
                    : null);
            breakEnemy(ctx, t, origin);
        }
        return;
    },
    arcaneBuildup: (ctx, action, eff) =>
    {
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
        for (const t of resolveTargets(ctx, action, eff.target))
        {
            if (usesSingleBreakMeter(ctx))
            {
                // Version 1 has one break meter (Poise) and retires arcaneExposure; the same amount fills Poise.
                const threshold = Number.isFinite(firedThreshold)
                    ? firedThreshold
                    : t.poiseMeter?.max || 0;
                const amount = eff.pct !== undefined
                    ? Math.floor(threshold * evalNum(ctx, action, eff.pct, 0, t) / 100)
                    : evalNum(ctx, action, eff.amount, 0, t);
                dealPoiseDamage(ctx, t, amount);
                continue;
            }
            addArcaneExposure(ctx, action.source, t, {
                school,
                amountFor: (cfg) => (eff.pct !== undefined
                    ? Math.floor(
                        ((Number.isFinite(firedThreshold) ? firedThreshold : cfg.threshold)
                            * evalNum(ctx, action, eff.pct, 0, t)) / 100,
                    )
                    : evalNum(ctx, action, eff.amount, 0, t)),
            });
        }
        return;
    },
});

function runOpcode(ctx, action, eff)
{
    if (runGuardStackOpcode(ctx, action, eff))
    {
        return;
    }
    if (eff.op === 'addCinders' && ctx.player && !ctx.run)
    {
        const amount = Math.max(0, evalNum(ctx, action, eff.amount, 0));
        ctx.proposalRewards ||= { cinders: 0 };
        ctx.proposalRewards.cinders += amount;
        if (ctx.playerKey)
        {
            ctx.proposalRewards.byPlayer ||= {};
            ctx.proposalRewards.byPlayer[ctx.playerKey] =
                (ctx.proposalRewards.byPlayer[ctx.playerKey] || 0) + amount;
        }
        ctx.emit('cindersChanged', {
            amount,
            total: ctx.proposalRewards.cinders,
            combatReward: true,
        });
        return;
    }
    if (RUN_OPCODES.includes(eff.op))
    {
        runRunOpcode(ctx, action, eff);
        return;
    }
    if (!COMBAT_OPCODES.includes(eff.op))
    {
        throw new Error(`Unknown opcode '${eff.op}'`);
    }

    const handler = OPCODE_HANDLERS[eff.op];
    if (!handler)
    {
        throw new Error(`Opcode '${eff.op}' has no implementation`);
    }
    handler(ctx, action, eff);
}

/** Validate all authored HP payments before any card, resource, queue or RNG change. */
export function preflightCardHp(ctx, def, source, target, meta)
{
    const counters = ctx.rng?.getCounters();
    const remaining = new Map();
    try
    {
        for (const effect of def.effects || [])
        {
            if (effect.op !== 'loseHp')
            {
                continue;
            }
            const action = { effect, source, owner: source, target, card: def, meta };
            if (effect.if && !Triggers.evalPredicate(ctx, effect.if, action))
            {
                continue;
            }
            for (const entity of resolveTargets(ctx, action, effect.target))
            {
                const amount = Math.max(0, evalNum(ctx, action, effect.amount, 0, entity))
                    * Math.max(0, evalNum(ctx, action, effect.repeat, 1));
                const hp = remaining.get(entity) ?? entity.hp;
                if (effect.nonlethal && amount >= hp)
                {
                    throw Object.assign(new Error('Not enough HP for a nonlethal offering'), {
                        playRefusal: {
                            reason: 'cost',
                            resource: 'hp',
                            need: (entity.hp - hp) + amount + 1,
                            have: entity.hp,
                        },
                    });
                }
                remaining.set(entity, Math.max(0, hp - amount));
            }
        }
    }
    finally
    {
        if (counters)
        {
            ctx.rng.restoreCounters(counters);
        }
    }
}

// ---------------------------------------------------------------------------
// Run-level opcodes (events, shops, rewards reuse the same DSL — SPEC §3.4)
// ---------------------------------------------------------------------------

export const RUN_OPCODE_HANDLERS = Object.freeze({
    addCinders: (ctx, action, eff) =>
    {
        const run = ctx.run;
        const n = evalNum(ctx, action, eff.amount, 0);
        run.cinders = Math.max(0, run.cinders + n);
        ctx.emit('cindersChanged', { amount: n, total: run.cinders });
        return;
    },
    addCardToDeck: (ctx, action, eff) =>
    {
        const run = ctx.run;
        ctx.registries.cards.get(eff.card); // throws on dangling id
        run.deck.push({ instanceId: ctx.nextInstanceId(), cardId: eff.card, upgraded: false });
        recordCollectedCards(run);
        return;
    },
    removeCardFromDeck: (ctx, action, eff) =>
    {
        const run = ctx.run;
        // Run-owned basics retire their slot; item grants remain equipment-owned.
        let idx = -1;
        if (eff.card)
        {
            idx = run.deck.findIndex((c) => c.cardId === eff.card && canRemoveDeckCard(c));
        }
        else if (eff.random)
        {
            const candidates = run.deck.map((c, i) => i).filter((i) =>
                canRemoveDeckCard(run.deck[i])
            );
            idx = candidates.length
                ? candidates[Math.floor(ctx.rng.float('misc') * candidates.length)]
                : -1;
        }
        if (idx >= 0)
        {
            removeDeckCard(run, run.deck[idx].instanceId);
        }
        return;
    },
    // W25-R: an event that raises a card's rank (the shared rank-up service), on the card a seeded pick chooses. `cost` cinders are paid
    // only when a card rises, so a run that cannot rank cards (Legacy, or every card capped) keeps its purse.
    rankUpCard: (ctx, action, eff) =>
    {
        const run = ctx.run;
        const candidates = RankUpReady(ctx.registries, run); // only a card the full-upgrade rule lets rise
        const cost = Number.isSafeInteger(eff.cost) && eff.cost > 0 ? eff.cost : 0;
        if (!candidates.length || run.cinders < cost)
        {
            return;
        }
        const chosen = eff.random ? ctx.rng.pick('misc', candidates) : candidates[0];
        RaiseCardRank(ctx.registries, run, chosen.instanceId);
        run.cinders -= cost;
        return;
    },
    upgradeCard: (ctx, action, eff) =>
    {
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
            .filter((candidate) =>
                candidate.core ? candidate.itemKind !== 'relic' : candidate.itemKind === 'armament'
            )
            .map((candidate) => ({
                candidate,
                cards: candidate.core
                    ? coreAffectedCards(candidate.coreCardRows)
                    : candidate.affectedCards,
            }))
            .filter(({ cards }) => cards.length > 0)
            .filter(({ cards }) => !eff.card || cards.some((card) => card.cardId === eff.card))
            .map(({ candidate }) => ({
                kind: 'armament',
                id: candidate.core ? candidate.itemRef : candidate.armamentId,
            }));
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
            .filter((card) =>
                !card.sourceArmamentId && !card.grantedBy && (!eff.card || card.cardId === eff.card)
            )
            // Core (card steps on): any card with a next step below the 10-upgrade cap; the event is free. Otherwise
            // only a card with an authored upgrade that is not upgraded yet.
            .filter((card) => (cardUpgradeStepsOn(run)
                ? freeCardUpgradeStep(run, ctx.registries, card) !== null
                : !card.upgraded && ctx.registries.cards.has(card.cardId)
                    && !!ctx.registries.cards.get(card.cardId).upgrade)
            )
            .map((card) => ({ kind: 'card', card }));
        const candidates = [...armaments, ...ordinary];
        if (candidates.length === 0)
        {
            return;
        }
        const chosen = eff.random ? ctx.rng.pick('misc', candidates) : candidates[0];
        if (chosen.kind === 'armament')
        {
            // A configured (Core) run only commits equipment upgrades inside a Smith service; this reward is one.
            const commit = () =>
                commitSmithing(ctx.registries, run, chosen.id, undefined, { free: true });
            const receipt = gameProfileServiceActive(run, 'smith')
                ? commit()
                : withGameProfileService(run, 'smith', commit);
            ctx.emit('armamentSmithed', receipt);
        }
        else if (cardUpgradeStepsOn(run))
        {
            applyFreeCardUpgrade(run, ctx.registries, chosen.card);
        }
        else
        {
            chosen.card.upgraded = true;
        }
        return;
    },
    addRelic: (ctx, action, eff) =>
    {
        const run = ctx.run;
        let relicId = eff.id || null;
        if (!relicId && eff.random)
        {
            // Quest-pool relics are never "a random relic" — they are the named
            // reward of the choice that grants them (RELIC_POOLS, model/schemas.js).
            const pool = ctx.registries.relics.ids()
                .filter((id) =>
                    !run.relics.includes(id) && relicInRewardPool(ctx.registries.relics.get(id))
                );
            if (pool.length === 0)
            {
                return;
            }
            relicId = ctx.rng.pick('relicRewards', pool);
        }
        if (relicId && !run.relics.includes(relicId))
        {
            ctx.registries.relics.get(relicId); // throws on dangling id
            run.relics.push(relicId);
            GrantRelicCardCopies(ctx.registries, run, relicId); // a copy relic queues its one-time copy door
            syncFlaskGrowth(ctx.registries, run); // growth chain: a relic source binds the moment it is held
            reconcileRunLoadoutHp(ctx.registries, run); // relic properties (maxMana1) raise the pools the moment it is held
        }
        return;
    },
    addFlask: (ctx, action, eff) =>
    {
        const run = ctx.run;
        let flaskId = eff.id || null;
        if (!flaskId && eff.random)
        {
            const pool = ctx.registries.flasks.ids();
            if (pool.length === 0)
            {
                return;
            }
            flaskId = ctx.rng.pick('flaskRewards', pool);
        }
        if (flaskId)
        {
            acquireFlask(ctx.registries, run, flaskId);
        }
        return;
    },
    addFlaskCapacity: (ctx, action, eff) =>
    {
        const run = ctx.run;
        const kind = eff.kind;
        if (
            !run.flaskCharges || !['hp', 'mana'].includes(kind) || !Number.isInteger(eff.amount)
            || eff.amount <= 0
        )
        {
            return;
        }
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
    loseMaxHpPct: (ctx, action, eff) =>
    {
        const run = ctx.run;
        const pct = evalNum(ctx, action, eff.pct, 0);
        if (!Number.isInteger(run.maxHpAdjustment))
        {
            throw new Error('loseMaxHpPct requires the run maxHpAdjustment ledger');
        }
        const before = run.maxHp;
        run.maxHp = Math.max(1, Math.floor(run.maxHp * (1 - pct / 100)));
        run.maxHpAdjustment += run.maxHp - before;
        run.hp = Math.min(run.hp, run.maxHp);
        return;
    },
    startCombat: (ctx, action, eff) =>
    {
        const run = ctx.run;
        ctx.registries.encounters.get(eff.encounterId); // throws on dangling id
        run.combatEntered = eff.encounterId;
        return;
    },
    swapClass: (ctx, action, eff) =>
    {
        const run = ctx.run;
        // Plan phase 5c: the core card is replaced (model/classSwap.js). A
        // random swap rolls on the 'misc' stream among every other class.
        const others = ctx.registries.classes.ids().filter((id) => id !== run.class);
        const classId = eff.random
            ? (others.length ? ctx.rng.pick('misc', others) : run.class)
            : eff.classId;
        swapRunClass(ctx.registries, run, classId);
        return;
    },
    refillFlasks: (ctx, action, eff) =>
    {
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

function runRunOpcode(ctx, action, eff)
{
    const run = ctx.run;
    if (!run)
    {
        throw new Error(
            `Run-level opcode '${eff.op}' requires a run context (use executeRunEffects)`,
        );
    }
    const handler = RUN_OPCODE_HANDLERS[eff.op];
    if (!handler)
    {
        throw new Error(`Run opcode '${eff.op}' has no implementation`);
    }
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
export function createRunContext({ run, registries, rng }, { healMult = 1, refillOpts = {} } = {})
{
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
        emit(type, payload)
        {
            Triggers.emitEvent(ctx, type, payload);
        },
        enqueue(a)
        {
            ctx.queue.push(a);
        },
        // Each run context starts its counter at 0, so an id is skipped while any
        // owned card (deck ∪ sideboard, §14.1) still holds it.
        nextInstanceId()
        {
            const owned = new Set(
                [...(run.deck || []), ...(run.sideboard || [])].map((c) => c && c.instanceId),
            );
            let id;
            do
            id = `run${++ctx._idCounter}`;
            while (owned.has(id));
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
export function syncRunContext(ctx)
{
    const { run, player } = ctx;
    player.hp = run.hp;
    player.maxHp = run.maxHp;
    player.mana = run.mana;
    player.maxMana = run.maxMana;
    player.alive = run.hp > 0;
    return ctx;
}

/** drainRunContext(ctx) — run the queue to empty (bounded), then write the facade back. */
export function drainRunContext(ctx)
{
    let guard = 0;
    while (ctx.queue.length)
    {
        if (++guard > 1000)
        {
            throw new Error('Run effect queue did not drain');
        }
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
export function executeRunEffects({ run, registries, rng }, effects, meta = {})
{
    const ctx = createRunContext({ run, registries, rng });
    const facade = ctx.player;
    for (const eff of effects)
    {
        ctx.enqueue({ effect: eff, source: facade, owner: facade, target: facade, meta });
    }
    drainRunContext(ctx);
    return { events: ctx.eventLog };
}

/** Spend one permanent restorative charge and apply its authored run effects. */
export function useRunChargeFlask({ run, registries, rng, kind })
{
    const def = chargeFlaskDefinition(registries, kind);
    const currentKey = `${kind}Current`;
    if (!def || !run.flaskCharges || run.flaskCharges[currentKey] <= 0)
    {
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
