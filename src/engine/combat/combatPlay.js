// src/engine/combat/combatPlay.js — playing a card: costs, targets, effects and the follow-up.

import { effectLifecycleConfig } from '../../content/generated/effectLifecycleConfig.js';
import { QueueGearCardPlayed } from '../gearHooks.js';
import {
    assertRangeCardEnabled,
    paidCounterRange,
    rangeCardSourceSnapshots,
} from '../combatEngagement.js';
import { proposalCardPlan, applyProposalPlan } from '../proposalStatusRuntime.js';
import { QueueItemSkillPlayed } from '../itemPropertyHooks.js';
import {
    selectCardVariant,
    PlayConditionEnemies,
    PlayConditionMet,
    ChoiceModeCard,
} from '../cardBehavior.js';
import {
    configuredCombat,
    configuredModule,
    setProfileStance,
} from '../gameProfileCombat.js';
import { resolveCombatCard } from '../combatExpansion.js';
import * as Control from '../combatStatusControl.js';
import * as Blight from '../ashenBlight.js';
import { enqueueExpandedAction } from '../combatExpansionActions.js';
import {
    prepareTacticalCard,
    enqueueCounterWard,
    wieldedArmament,
} from '../combatCardTactics.js';
import { cardTargetPlan, assertCardTarget } from '../../model/cardTargets.js';
import * as A from '../actions.js';
import * as R from '../abilityRiders.js';
import { RestoreLiveStats } from '../liveStats.js';
import * as F from '../combatRules.js';
import * as Reactions from '../combatReactions.js';
import { findEntity } from '../triggers.js';
import { HoldPlayForChain } from '../playChain.js';
import { EffectsDeep } from '../../model/composeChoices.js';
import { cardKind } from '../../model/tree.js';
import { CategoryAllowsPlay } from '../../model/cardPlaces.js';
import {
    cardChoice,
    assertCardChoice,
    CardModeEffects,
} from '../../model/cardChoices.js';
import { DrainQueue as drainQueue, LinkCardPlay } from './combatQueue.js';
import {
    IsVariableCard as isVariableCard,
    NeedsEnemyTarget as needsEnemyTarget,
    PlayCosts as playCosts,
    ActionCardCarrier as actionCardCarrier,
    PreparingPreview as preparingPreview,
} from './combatCosts.js';
import { CardNeedsEnemyTargetNow as cardNeedsEnemyTargetNow } from './combatCardPlan.js';
import { FinishAbilityPlay as finishAbilityPlay } from './combatTurn.js';


function doPlayCard(
    combat,
    { cardInstanceId, targetId, choice, upcastTier, upcastRanks, rangeRoute },
)
{
    if (combat.phase !== 'player' && !combat._reactionPlaying)
    {
        throw new Error('Cards can only be played on the player turn');
    }
    const p = combat.player;
    const idx = combat.piles.hand.findIndex((c) => c.instanceId === cardInstanceId);
    if (idx < 0)
    {
        throw new Error(`Card '${cardInstanceId}' is not in hand`);
    }
    const inst = combat.piles.hand[idx];
    let def = resolveCombatCard(combat, inst, { upcastTier, upcastRanks });
    assertRangeCardEnabled(combat, def);
    const kws = def.keywords || [];
    const statusPlan = proposalCardPlan(combat, p, def);
    if (!statusPlan.allowed)
    {
        throw F.playRefusal(statusPlan.refusal, 'controlled');
    }
    if (!Control.controlGate(combat, p, def).allowed)
    {
        throw F.playRefusal(
            'Recover from the active control statuses before playing cards',
            'controlled',
        );
    }
    if (p.ashenBlight?.milestones?.some(row => row.path === null))
    {
        throw new Error('Choose the pending Ashen Blight feat first');
    }
    const chosen = assertCardChoice(cardChoice(combat.registries, def, p.classId), choice);
    def = ChoiceModeCard(def, chosen, combat);

    if (combat.registries.framework.isUnplayable(def) || !CategoryAllowsPlay(combat.registries, def))
    {
        throw F.playRefusal(`'${def.name}' is unplayable`, 'unplayable');
    }

    const isX = isVariableCard(combat, def);
    let { energy: cost, mana: manaCost, stamina: staminaCost } = playCosts(combat, def);
    def = selectCardVariant(
        combat,
        def,
        { energy: cost, mana: manaCost, stamina: staminaCost },
        targetId ? findEntity(combat, targetId) : null,
    );
    def = CardModeEffects(def, chosen);

    const players = [{ id: p.id, alive: p.alive, connected: true }];
    const targetPlan = cardTargetPlan(def, p.id, combat.enemies, players, { solo: true });
    const chargedEnemyTarget = targetPlan.mode === 'friendly'
        && cardNeedsEnemyTargetNow(combat, inst.instanceId);
    assertCardTarget(
        chargedEnemyTarget
            ? cardTargetPlan(
                { ...def, combatPreview: { needsTarget: true } },
                p.id,
                combat.enemies,
                players,
                { solo: true },
            )
            : targetPlan,
        targetId,
    );
    let target = null;
    if (targetId != null)
    {
        target = findEntity(combat, targetId);
        if (!target || !target.alive)
        {
            throw new Error(`Invalid target '${targetId}'`);
        }
    }
    else if (needsEnemyTarget(def) || chargedEnemyTarget)
    {
        // An unaimed card with a play condition takes the first living enemy that meets it.
        target = (def.playIf && PlayConditionEnemies(combat, def)[0])
            || combat.enemies.find(e => e.alive) || null;
        if (!target)
        {
            throw new Error('No living enemy to target');
        }
    }
    if (!PlayConditionMet(combat, def, target))
    {
        throw F.playRefusal(`'${def.name}' cannot be played now`, 'unplayable');
    }

    // WHAT THE CARD IS comes from its kind tag (model/tree.js cardKind), never
    // from `def.type` — every reader downstream (the attack counter, the
    // cardTypeIs predicate, the cardPlayed receipt) sees the kind.
    const kind = cardKind(def);
    const cardRef = actionCardCarrier(combat, p, def, inst, kind, true);
    const { derivedTags } = cardRef;
    if (combat._reactionPlaying)
    {
        cardRef.reactionDepth = 1;
    }
    cardRef.committedInstance = structuredClone(inst);
    if (Number.isInteger(def.upcastTier))
    {
        cardRef.upcastTier = def.upcastTier;
    }
    const sourceSnapshots = rangeCardSourceSnapshots(combat, def, p, cardRef);
    if (
        combat.gameProfile?.foundation?.mode === 'configured'
        && (sourceSnapshots?.size || EffectsDeep(def.effects).some(effect => effect.op === 'damage')
            || cardRef.combatProfile?.maneuver === 'counter')
    )
    {
        // Reuse the damage-type resolver's chosen piece. This receipt field must
        // never become sourceArmamentId, which also scopes combat rating bonuses.
        const capturedSource = sourceSnapshots?.values().next().value;
        const resolvedSource = capturedSource?.resolvedSource;
        const used = capturedSource && Object.hasOwn(capturedSource, 'usedArmamentId')
            ? capturedSource.usedArmamentId
            : resolvedSource
            ? resolvedSource.sourceType === 'unarmed' ? null : resolvedSource.itemId
            : wieldedArmament(
                combat,
                cardRef,
                p,
                cardRef.attack?.source
                    || (cardRef.combatProfile?.camp === 'spell' ? 'spell' : 'weapon'),
            )?.id || null;
        if (used !== undefined)
        {
            cardRef.usedArmamentId = used;
            cardRef.committedInstance.usedArmamentId = used;
        }
    }
    if (cardRef.combatProfile?.maneuver === 'counter' && sourceSnapshots?.size)
    {
        Object.assign(cardRef, sourceSnapshots.values().next().value);
    }
    const before = {
        ...R.beforeAbilityPlay(combat, p),
        cardTargetsAllEnemies: R.cardTargetsAllEnemies(def),
    };
    A.preflightCardHp(combat, def, p, target, before);
    if (combat.combatExpansionVersion === 2)
    {
        const check = playCosts(
            preparingPreview(combat, inst, def, def.playIf ? target?.id : targetId),
            def,
        );
        if (p.energy < check.energy)
        {
            throw F.playRefusal('Not enough Stamina or Mana', 'cost', {
                resource: 'stamina',
                need: check.energy,
                have: p.energy,
            });
        }
        if (p.mana < check.mana)
        {
            throw F.playRefusal('Not enough Stamina or Mana', 'cost', {
                resource: 'mana',
                need: check.mana,
                have: p.mana,
            });
        }
        const payment = Blight.payAshenBlight(combat, p, {
            amount: def.ashenBlightCost || 0,
            receiptId: `${combat.combatKey}:${p.combatOwnerCycle}:${
                p.counters.cardsPlayedThisCombat + 1
            }:${inst.instanceId}`,
            combatKey: combat.combatKey,
        });
        if (payment.recorded)
        {
            combat.emit('ashenBlightPaid', {
                sourceId: p.id,
                amount: payment.paid,
                value: payment.value,
            });
        }
        if (payment.terminal)
        {
            p.energy -= check.energy;
            p.mana -= check.mana;
            combat.piles.hand.splice(idx, 1);
            combat.piles.exhaust.push(inst);
            RestoreLiveStats(combat);
            p.hp = 0;
            p.alive = false;
            combat.phase = 'ended';
            combat.result = 'defeat';
            Reactions.finishReactions(combat);
            combat.emit('ashenBlightLost', { targetId: p.id, reason: 'threshold' });
            return;
        }
    }
    combat.emit('cardPreparing', {
        cardInstanceId: inst.instanceId,
        cardId: inst.cardId,
        cardType: kind,
        cardTags: cardRef.authoredTags,
        abilityKind: cardRef.abilityKind,
        sourceId: p.id,
        targetId: target?.id || null,
        ...before,
    });
    drainQueue(combat);
    const charges = R.matchingAbilityCharges(p, cardRef, {
        enemyAvailable: combat.enemies.some(e => e.alive),
    });
    const chargedEffects = R.abilityChargedEffects(
        def.effects || [],
        charges,
        combat.enemies.some(e => e.alive),
        combat,
    );
    if (chargedEffects !== def.effects)
    {
        if (target && target.kind !== 'enemy')
        {
            throw new Error('Buildup charge requires a living enemy target');
        }
        target ||= combat.enemies.find(e => e.alive) || null;
    }
    ({ energy: cost, mana: manaCost, stamina: staminaCost } = playCosts(combat, def));
    const counterRange = paidCounterRange(combat, p, cardRef, {
        energy: cost,
        stamina: staminaCost,
        mana: manaCost,
    }, rangeRoute || 'advance');
    if (counterRange)
    {
        ({ energy: cost, stamina: staminaCost, mana: manaCost } = counterRange.costs);
        cardRef.rangeCounterReservation = counterRange.reservation;
    }
    if (p.energy < cost)
    {
        throw F.playRefusal('Not enough Actions (Stamina) to play this card', 'cost', {
            resource: 'stamina',
            need: cost,
            have: p.energy,
        });
    }
    if (p.mana < manaCost)
    {
        throw F.playRefusal('Not enough mana to play this card', 'cost', {
            resource: 'mana',
            need: manaCost,
            have: p.mana,
        });
    }

    // Pay cost (X-cost consumes ALL energy — SPEC §4.3).
    p.energy -= cost;
    if (cost > 0 || isX)
    {
        combat.emit('energySpent', { amount: cost });
    }
    p.mana -= manaCost;
    if (manaCost > 0)
    {
        combat.emit('manaSpent', { amount: manaCost });
    }
    if (staminaCost > 0)
    {
        p.counters.staminaSpentThisTurn = (p.counters.staminaSpentThisTurn || 0) + staminaCost;
        combat.emit('staminaSpent', { amount: staminaCost });
    }

    // Remove from hand; bump counters (used by predicates + formulas).
    combat.piles.hand.splice(idx, 1);
    p.counters.cardsPlayedThisTurn += 1;
    p.counters.cardsPlayedThisCombat += 1;
    const meta = {
        ...before,
        proposalTargetDecisions: {},
        energySpent: cost,
        manaSpent: manaCost,
        staminaSpent: staminaCost,
        ordinalThisTurn: p.counters.cardsPlayedThisTurn,
        ordinalThisCombat: p.counters.cardsPlayedThisCombat,
        attackOrdinal: null,
        ...(chosen != null ? { choice: chosen } : {}),
    };
    if (kind === 'attack')
    {
        p.counters.attacksPlayedThisCombat += 1;
        meta.attackOrdinal = p.counters.attacksPlayedThisCombat;
    }
    // Enqueue the card's own effects first, then announce the play — triggers
    // reacting to cardPlayed enqueue after the card's effects (FIFO).
    R.recordAbilityCard(p, cardRef, manaCost, def.choiceModeGrowth ? chosen : null);
    R.consumeAbilityCharges(p, charges.keys);
    if (charges.keys.length)
    {
        combat.emit('cardChargeConsumed', {
            keys: charges.keys,
            cardId: inst.cardId,
            sourceId: p.id,
        });
    }
    combat.pendingAbilityPlay = {
        instance: inst,
        ref: cardRef,
        kind,
        printedManaCost: def.manaCost || 0,
        targetId: target?.id || null,
        before,
    };
    const charged = new Set();
    const tacticalEffects = prepareTacticalCard(combat, p, target, cardRef, chargedEffects, meta, {
        damageBonus: charges.damage + charges.damageEffect,
        poiseBonus: charges.break,
    });
    if (configuredCombat(combat))
    {
        const limit = configuredModule(combat, 'cards')?.freeCommandLimit ?? 32;
        if ((combat.gameProfileCommands || 0) >= limit)
        {
            throw new Error('Turn work budget reached; End Turn remains available');
        }
        combat.gameProfileCommands = (combat.gameProfileCommands || 0) + 1;
        setProfileStance(combat, p, cardRef);
    }
    const expandedActions = [];
    for (
        const [index, action] of F.cardActions(
            combat,
            { ...def, effects: tacticalEffects },
            p,
            target,
            cardRef,
            meta,
            sourceSnapshots,
        ).entries()
    )
    {
        action.meta = { ...action.meta, abilityEffectIndex: index };
        expandedActions.push(action);
    }
    R.attachInCardOrder(combat, expandedActions, charges, charged);
    R.holdAbilityCharges(combat, charges, charged);
    cardRef.rangeRoute = rangeRoute || 'advance';
    cardRef.rangeBaseCosts = { energy: cost, stamina: staminaCost, mana: manaCost };
    const acceptedGroup = enqueueExpandedAction(combat, expandedActions, {
        source: p,
        target,
        carrier: cardRef,
    });
    if (acceptedGroup?.carrier.rangePlan)
    {
        const extra = acceptedGroup.carrier.rangePlan.advanceSp;
        cost += extra;
        staminaCost += extra;
    }
    applyProposalPlan(combat, statusPlan, p, target, cardRef);
    if (!configuredCombat(combat))
    {
        enqueueCounterWard(combat, p, cardRef, meta);
    }
    combat.emit('cardPlayed', {
        ...before,
        abilityKind: cardRef.abilityKind,
        printedManaCost: def.manaCost || 0,
        sourceId: p.id,
        ...(combat.combatExpansionVersion === 2
            ? {
                cardInstance: structuredClone(
                    combat.gameProfile?.foundation?.mode === 'configured'
                        ? cardRef.committedInstance
                        : inst,
                ),
                ...(def.upcast ? { upcastTier: def.upcastTier ?? def.upcast.baseTier } : {}),
            }
            : {}),
        cardInstanceId: inst.instanceId,
        cardId: inst.cardId,
        cardType: kind,
        cardTags: cardRef.tags || [],
        derivedTags,
        targetId: target ? target.id : null,
        ordinalThisTurn: meta.ordinalThisTurn,
        ordinalThisCombat: meta.ordinalThisCombat,
        attackOrdinal: meta.attackOrdinal,
        energySpent: cost,
        manaSpent: manaCost,
        staminaSpent: staminaCost,
    });
    QueueItemSkillPlayed(combat, p, def); // W25 step 6: the first skill each turn draws
    const gearStrengthGrants = QueueGearCardPlayed(combat, p, def, cardRef); // owner, 2026-11-18: what playing a card grants (gear play grants)
    if (gearStrengthGrants.length)
    {
        combat.pendingAbilityPlay.gearStrengthGrants = gearStrengthGrants;
    }
    const allCardTags = [
        ...(def.tags || []),
        ...(cardRef.tags || []),
        ...(cardRef.authoredTags || []),
    ];
    const {
        ops: lifecycleOps,
        tags: lifecycleTags,
        targets: recurringTargets,
        recurringExcludedDebuffs,
    } = effectLifecycleConfig;
    const hasRecurringTag = allCardTags.includes(lifecycleTags.recurring);
    const recurringEffects = (tacticalEffects || []).filter((eff) =>
    {
        if (!eff)
        {
            return false;
        }
        if (eff.recurring === true)
        {
            return true;
        }
        return hasRecurringTag
            && eff.target === recurringTargets.self
            && (eff.op === lifecycleOps.changeAttribute
                || (eff.op === lifecycleOps.applyStatus
                    && !recurringExcludedDebuffs.includes(eff.status)));
    });
    if (recurringEffects.length)
    {
        p.recurringBuffs ||= [];
        p.recurringBuffs.push({
            cardId: inst.cardId,
            name: def.name,
            effects: structuredClone(recurringEffects).map((eff) =>
            {
                delete eff.recurring;
                return eff;
            }),
        });
    }
    drainQueue(combat);
    // Recorded once the play resolves (after any choice or reaction), so a chain reads only the plays before it.
    HoldPlayForChain(combat, p, [...(cardRef.tags || []), ...(derivedTags || [])]);
    // An enemy reaction window on this card's own root: it resolves when the root resumes.
    if (Reactions.deferRootPlay(combat))
    {
        return;
    }

    finishAbilityPlay(combat);
}

LinkCardPlay(doPlayCard);

export const DoPlayCard = doPlayCard;
