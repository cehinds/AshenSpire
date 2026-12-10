// src/engine/combat/combatCosts.js — what a card costs to play, and the preparing preview.

import { OwnCardRank } from '../../model/cardRank.js';
import { GearManaCost, GearTypeEffectsEnabled } from '../../model/gearEffects.js';
import { core2MultiHitRulesEnabled } from '../../model/core2ActionPolicy.js';
import { proposalCardPlan } from '../proposalStatusRuntime.js';
import { ChoiceModeCard } from '../cardBehavior.js';
import { hasCardChoice } from '../cardZones.js';
import { configuredCombat, profileCardCosts } from '../gameProfileCombat.js';
import { stanceStaminaCost, stanceManaCost } from '../../model/stanceRules.js';
import { resolveCombatCard } from '../combatExpansion.js';
import { tacticalCarrier } from '../combatCardTactics.js';
import { immediateCardEffects } from '../../model/cardTargets.js';
import { spellCardCostSurcharge } from '../../model/combatCardProfile.js';
import { CardChargeRules, IsVariableCost } from '../../model/chargedCost.js';
import * as R from '../abilityRiders.js';
import * as F from '../combatRules.js';
import {
    emitEvent,
    findEntity,
    hasEventTriggers,
} from '../triggers.js';
import { passiveSum } from '../../model/registries.js';
import { focusManaDiscount, applyFocusManaDiscount } from '../../model/focusMana.js';
import { SpellCostRules, SpellCostAdjust } from '../spellCosts.js';
import { ownRestoreFunds, multiHitSpFloor } from '../../model/actionCosts.js';
import { cardKind } from '../../model/tree.js';
import { playerWeightClass } from '../../model/combatWeight.js';
import { gripOf, gripTags } from '../../model/loadout.js';
import { CardModeEffects } from '../../model/cardChoices.js';
import { propertyMountsOf } from '../properties.js';
import { DrainQueue as drainQueue } from './combatQueue.js';


// A variable (X) price, read through the fight's charge rules.
function isVariableCard(combat, def)
{
    return IsVariableCost(def, CardChargeRules(combat.registries));
}

function needsEnemyTarget(def)
{
    return immediateCardEffects(def).some((eff) => eff.target === 'enemy');
}

// Effective numeric cost after relic passives (powerCostReduction, min 0).
// X-cost is unaffected (it always consumes all energy).
function effectiveCost(combat, def)
{
    if (isVariableCard(combat, def))
    {
        return 'X';
    }
    // The cost profile is the framework's call; this engine supplies the live
    // relic reduction and the framework applies it only where the card's
    // classification permits (Powers).
    return combat.registries.framework.costProfile(def, {
        powerCostReduction: passiveSum(
            combat.registries,
            combat.player.relicIds,
            'powerCostReduction',
            combat.itemUpgradeLevels || {},
            propertyMountsOf(combat, combat.player),
        ),
        weightClass: playerWeightClass(combat).weightClass,
    }).action;
}

// What playing this card costs right now, in every pool: Actions (X spends
// them all), Mana and Stamina, weight class and relic reductions applied. The
// one pricing doPlayCard pays, exported so a bot can ask before it plays.
function resolvedCardPlayCosts(combat, def, { choice = null } = {})
{
    return resolvedCardPriceReceipt(combat, def, choice).paid;
}

// Restore cards show their full discounted price, although their own restore
// funds part of the payment. Keep both amounts before payment clamps to zero.
function resolvedCardPriceReceipt(combat, def, choice = null)
{
    def = ChoiceModeCard(def, choice, combat);
    def = CardModeEffects(def, def.selectedChoice);
    const result = baseCardPriceReceipt(combat, def),
        status = proposalCardPlan(combat, combat.player, def);
    if (status.staminaTax || status.manaTax)
    {
        result.paid = {
            ...result.paid,
            energy: result.paid.energy + status.staminaTax,
            stamina: result.paid.stamina + status.staminaTax,
            mana: result.paid.mana + status.manaTax,
        };
        result.display = {
            ...result.display,
            action: result.display.action + status.staminaTax,
            stamina: result.display.stamina + status.staminaTax,
            mana: result.display.mana + status.manaTax,
        };
    }
    // With spell cost rules every spell is priced by engine/spellCosts.js, so face, quote, bot and payment agree.
    // Without them (older fights) a held Focus takes Mana off a magic card in Prepared.
    if (SpellCostRules(combat))
    {
        const paid = SpellCostAdjust(combat, def, {
                stamina: result.paid.stamina,
                mana: result.paid.mana,
            }),
            shown = SpellCostAdjust(combat, def, {
                stamina: result.display.stamina,
                mana: result.display.mana,
            });
        result.paid = {
            ...result.paid,
            mana: paid.mana,
            stamina: paid.stamina,
            ...(isVariableCard(combat, def) ? {} : { energy: paid.stamina }),
        };
        result.display = {
            ...result.display,
            mana: shown.mana,
            stamina: shown.stamina,
            ...(isVariableCard(combat, def) ? {} : { action: shown.stamina }),
        };
        return result;
    }
    const focus = GearTypeEffectsEnabled(combat)
        ? 0
        : focusManaDiscount(
            combat.registries,
            combat.loadout,
            combat.player?.classId,
            def,
            combat.player,
        );
    if (focus > 0)
    {
        result.paid = { ...result.paid, mana: applyFocusManaDiscount(result.paid.mana, focus) };
        result.display = {
            ...result.display,
            mana: applyFocusManaDiscount(result.display.mana, focus),
        };
    }
    result.paid = { ...result.paid, mana: GearManaCost(def, result.paid.mana) };
    result.display = { ...result.display, mana: GearManaCost(def, result.display.mana) };
    return result;
}
function baseCardPriceReceipt(combat, def)
{
    if (configuredCombat(combat))
    {
        const paid = profileCardCosts(combat, def);
        // Multi-hit floor (owner, 2026-10-25): a fixed Core cost is read here, so the floor applies here too.
        const hitFloor = core2MultiHitRulesEnabled(combat)
            ? multiHitSpFloor(def, { mana: paid.mana })
            : 0;
        if (hitFloor > paid.stamina)
        {
            paid.energy = hitFloor;
            paid.stamina = hitFloor;
        }
        return {
            paid,
            display: { action: paid.energy, stamina: paid.stamina, mana: paid.mana },
            selfFunded: false,
        };
    }
    const weightClass = playerWeightClass(combat).weightClass;
    const pools = combat.registries.framework.costProfile(def, { weightClass });
    // A break-even restore pays its own part of the price (owner, 2026-10-13; model/actionCosts.js ownRestoreFunds).
    const funds = ownRestoreFunds(def);
    // Silenced (v2): each stack adds 1 SP to a spell-camp card. An X card already spends every point.
    const silenced = combat.combatExpansionVersion === 2 && !isVariableCard(combat, def)
        ? spellCardCostSurcharge(combat.player, def)
        : 0;
    const cardMana = Math.max(0, pools.mana + (def.upcastSurcharge || 0));
    const grown = def.modeCostGrowthApplied?.stamina || 0;
    const fullStamina = isVariableCard(combat, def)
        ? combat.player.stamina + (def.upcastSurcharge || 0)
        : Math.max(
            0,
            stanceStaminaCost(
                effectiveCost(combat, def) - grown,
                combat.player,
                def,
                combat,
                cardMana,
            ) + grown + (def.upcastSurcharge || 0) + silenced,
        );
    const fullMana = stanceManaCost(
        Math.max(
            0,
            pools.mana + (def.upcastSurcharge || 0)
                - R.matchingAbilityCharges(combat.player, {
                    ...def,
                    type: cardKind(def),
                    authoredTags: def.cardTags || def.tags,
                }).manaDiscount,
        ),
        combat.player,
        def,
        combat,
    );
    const stamina = isVariableCard(combat, def)
        ? fullStamina
        : Math.max(0, fullStamina - funds.stamina);
    return {
        paid: { energy: stamina, mana: Math.max(0, fullMana - funds.mana), stamina },
        display: { action: fullStamina, mana: fullMana, stamina: fullStamina },
        selfFunded: funds.stamina > 0 || funds.mana > 0,
    };
}

function playCosts(combat, def, choice = null)
{
    return resolvedCardPlayCosts(combat, def, { choice });
}

/** cardPlayCosts(combat, cardInstanceId) → { energy, mana, stamina } for a card in hand. */
function cardPlayCosts(combat, cardInstanceId, upcastRanks, { choice = null } = {})
{
    const inst = combat.piles.hand.find((c) => c.instanceId === cardInstanceId);
    if (!inst)
    {
        throw new Error(`Card '${cardInstanceId}' is not in hand`);
    }
    const def = resolveCombatCard(combat, inst, { upcastRanks });
    return preparedPlayCosts(combat, inst, def, undefined, choice);
}

// A card's price as its play pays it: after its cardPreparing triggers (a preparing discount or surcharge), on a
// detached preview when anything listens. `targetId` aims the preview's preparing event.
function preparedPlayCosts(combat, inst, def, targetId, choice = null)
{
    def = ChoiceModeCard(def, choice, combat);
    def = CardModeEffects(def, def.selectedChoice);
    // cardPreparing has no ledger side effect in recordAbilityEvent/skill XP.
    // With no listener or queued work it cannot change any input to playCosts.
    // Custom buses, paused/resolving actions and all hook sources keep the exact
    // detached preview; actual card execution always retains its transaction.
    if (
        !combat.result && combat.player?.alive && combat.player.hp > 0
        && combat.enemies?.some(enemy => enemy.alive && enemy.hp > 0)
        && combat._emitEvent === emitEvent && Array.isArray(combat.queue)
        && combat.queue.length === 0
        && !hasCardChoice(combat) && !combat._abilityAction && !combat._emitDepth
        && !combat._foundationTransaction
        && !hasEventTriggers(combat, 'cardPreparing', { cardTags: def.cardTags || def.tags || [] })
    )
    {
        return playCosts(combat, def, choice);
    }
    return playCosts(preparingPreview(combat, inst, def, targetId), def, choice);
}

// The ability kind a card plays with: its authored kind, else spell
// for a source:spell card and maneuver for the rest. Play-time cardRef reads it.
function abilityKindOf(def)
{
    return def.abilityKind
        || ((def.cardTags || def.tags || []).includes('source:spell') ? 'spell' : 'maneuver');
}

/** Builds the tactical carrier shared by a forecast and a committed play. */
function actionCardCarrier(combat, source, def, inst, kind, committed = false)
{
    const derivedTags = gripTags(gripOf(combat.registries, combat.loadout, source.classId));
    const card = {
        abilityKind: abilityKindOf(def),
        abilityFamily: def.abilityFamily,
        ...(committed ? { abilityRank: def.abilityRank } : {}),
        sourceArmamentId: inst.sourceArmamentId || inst.weaponId,
        ratingId: inst.ratingId,
        ratingValue: inst.ratingValue,
        ratingCap: inst.ratingCap,
        equipmentRole: inst.equipmentRole,
        instanceId: inst.instanceId,
        cardId: inst.cardId,
        upgraded: inst.upgraded,
        ...(inst.upgradeSteps?.length ? { upgradeSteps: inst.upgradeSteps } : {}),
        ...(OwnCardRank(inst) > 0 ? { rank: inst.rank } : {}),
        ...(inst.skillBonus > 0 ? { skillBonus: inst.skillBonus } : {}),
        type: kind,
        tags: def.cardTags ?? (def.tags?.length ? def.tags : undefined),
        attack: def.attack,
        ...(def.gear ? { gear: def.gear } : {}),
        sourceHand: inst.sourceHand,
        derivedTags,
        // Tactical projection can replace tags. Trigger predicates still read the authored row.
        authoredTags: def.cardTags ?? (def.tags?.length ? def.tags : []),
        ...(committed && inst.grantedBy ? { grantedBy: inst.grantedBy } : {}),
        damageSchool: inst.damageSchool ?? def.damageSchool,
        ...(Number.isFinite(inst.magicShare ?? def.magicShare)
            ? { magicShare: inst.magicShare ?? def.magicShare }
            : {}),
        ...(typeof (inst.physicalDamageType ?? def.physicalDamageType) === 'string'
            ? { physicalDamageType: inst.physicalDamageType ?? def.physicalDamageType }
            : {}),
        exposureBuildupPerHit: inst.exposureBuildupPerHit ?? def.exposureBuildupPerHit,
        ...(def.cardRatingValues ? { cardRatingValues: def.cardRatingValues } : {}),
    };
    return Object.assign(card, tacticalCarrier(def, card, combat, source));
}

// A card's maneuver (SPEC §4.7): its combat profile's, else the `maneuver:*` tag the card carries.
function maneuverOf(def)
{
    if (def.combatProfile?.maneuver)
    {
        return def.combatProfile.maneuver;
    }
    const tag = (def.cardTags ?? def.tags ?? []).find((t) =>
        typeof t === 'string' && t.startsWith('maneuver:')
    );
    return tag ? tag.slice('maneuver:'.length) : undefined;
}

function preparingPreview(combat, inst, def, targetId)
{
    const clone = F.candidateState(combat, { detached: true });
    if (hasCardChoice(clone))
    {
        clone.queue = [];
        return clone;
    }
    // A reaction choice waiting on the live fight would hold the preview's trigger effects back
    // (beforeReactionAction); the detached preview prices the card as it will play.
    delete clone.pendingReaction;
    emitPreparing(clone, inst, def, targetId);
    return clone;
}

// One card's cardPreparing on a detached preview, drained.
function emitPreparing(clone, inst, def, targetId)
{
    clone._buffer = null;
    const target = targetId ? findEntity(clone, targetId) : clone.enemies.find(e => e.alive);
    clone.emit('cardPreparing', {
        cardInstanceId: inst.instanceId,
        cardId: inst.cardId,
        cardType: cardKind(def),
        cardTags: def.cardTags || def.tags || [],
        abilityKind: abilityKindOf(def),
        sourceId: clone.player.id,
        targetId: target?.id || null,
        ...R.beforeAbilityPlay(clone, clone.player),
        cardTargetsAllEnemies: R.cardTargetsAllEnemies(def),
    });
    drainQueue(clone);
}

export const IsVariableCard = isVariableCard;
export const NeedsEnemyTarget = needsEnemyTarget;
export const EffectiveCost = effectiveCost;
export const ResolvedCardPlayCosts = resolvedCardPlayCosts;
export const ResolvedCardPriceReceipt = resolvedCardPriceReceipt;
export const PlayCosts = playCosts;
export const CardPlayCosts = cardPlayCosts;
export const ActionCardCarrier = actionCardCarrier;
export const ManeuverOf = maneuverOf;
export const PreparingPreview = preparingPreview;
