// src/engine/combat/combatCardPlan.js — what a card needs before it is played: a target, choices, its timeline.

import { hasCardChoice } from '../cardZones.js';
import { resolveCombatCard } from '../combatExpansion.js';
import { cardTargetPlan } from '../../model/cardTargets.js';
import * as R from '../abilityRiders.js';
import * as Rounds from '../combatRoundsAdapter.js';
import {
    emitEvent,
    findEntity,
    hasEventTriggers,
} from '../triggers.js';
import { cardKind } from '../../model/tree.js';
import { cardChoice } from '../../model/cardChoices.js';
import { NeedsEnemyTarget as needsEnemyTarget, ManeuverOf as maneuverOf } from './combatCosts.js';
import { PreviewCard as previewCard } from './combatPreview.js';


/** Read only whether temporary buildup turns this card into an enemy aim.
 * Ordinary source cards need no full numeric preview. Uncertain preparing
 * work keeps the exact detached preview, including its validation/errors.
 */
function cardNeedsEnemyTargetNow(combat, cardInstanceId)
{
    const inst = combat.piles.hand.find(card => card.instanceId === cardInstanceId);
    if (!inst)
    {
        throw new Error(`Card '${cardInstanceId}' is not in hand`);
    }
    const def = resolveCombatCard(combat, inst);
    // Unlike the pricing optimization, this reader also runs inside the real
    // card transaction. Avoiding a nested preview never bypasses that outer
    // transaction or the actual cardPreparing event and its paid effects.
    if (
        !combat.result && combat.player?.alive && combat.player.hp > 0
        && combat.enemies?.some(enemy => enemy.alive && enemy.hp > 0)
        && combat._emitEvent === emitEvent && Array.isArray(combat.queue)
        && combat.queue.length === 0
        && !hasCardChoice(combat) && !combat._abilityAction && !combat._emitDepth
        && !hasEventTriggers(combat, 'cardPreparing', { cardTags: def.cardTags || def.tags || [] })
    )
    {
        const enemyAvailable = combat.enemies.some(enemy => enemy.alive);
        const charges = R.matchingAbilityCharges(
            combat.player,
            { ...def, type: cardKind(def), authoredTags: def.cardTags || def.tags },
            { enemyAvailable },
        );
        const effects = R.abilityChargedEffects(def.effects || [], charges, enemyAvailable, combat);
        return needsEnemyTarget({ ...def, effects });
    }
    return previewCard(combat, cardInstanceId).needsTarget;
}

/**
 * cardChoicePlan(combat, cardInstanceId) → the pending choice playing this
 * card offers ({ kind, options }), or null. The play intent answers it with
 * `choice` (model/cardChoices.js; SPEC §5.2 Warrior's Vow).
 */
function cardChoicePlan(combat, cardInstanceId)
{
    const inst = combat.piles.hand.find((c) => c.instanceId === cardInstanceId);
    if (!inst)
    {
        throw new Error(`Card '${cardInstanceId}' is not in hand`);
    }
    const plan = cardChoice(
        combat.registries,
        resolveCombatCard(combat, inst),
        combat.player.classId,
        combat.player.stanceId,
    );
    if (plan?.kind !== 'mode')
    {
        return plan;
    }
    return {
        ...plan,
        options: plan.options.map(option =>
        {
            const preview = previewCard(combat, cardInstanceId, undefined, undefined, {
                choice: option.id,
            });
            const costs = {
                energy: preview.cost,
                stamina: preview.staminaCost || 0,
                mana: preview.manaCost || 0,
            };
            return {
                ...option,
                costs,
                affordable: combat.player.energy >= costs.energy
                    && combat.player.stamina >= costs.stamina && combat.player.mana >= costs.mana,
            };
        }),
    };
}

// ---------------------------------------------------------------------------
// The stance view of a hand card (the target outline on the combat screen)
// ---------------------------------------------------------------------------

// The timeline's view of a card: an attack aims at its foe; a defensive card is for its owner.
function roundTimelineView(def, inst, cardInstanceId, target, aimsAtFoe, sp)
{
    const isAttack = cardKind(def) === 'attack' && Boolean(target);
    const kind = Rounds.playerKind({
        isAttack,
        effects: def.effects ?? [],
        maneuver: maneuverOf(def),
    });
    const tlTarget = kind === 'attack' || aimsAtFoe ? (target ? target.id : 'self') : 'self';
    const tags = Array.isArray(def.cardTags ?? def.tags) ? [...(def.cardTags ?? def.tags)] : [];
    return {
        id: inst.cardId,
        instanceId: cardInstanceId,
        kind,
        stance: Rounds.stanceFor(kind, tags),
        target: tlTarget,
        sp,
        tags,
    };
}

// The timeline view of a hand card aimed at targetId (null when the card is not in hand). Pays and queues nothing.
function cardTimelineViewFor(combat, instanceId, targetId = null)
{
    const p = combat.player;
    const inst = combat.piles.hand.find((c) => c.instanceId === instanceId);
    if (!inst)
    {
        return null;
    }
    const def = resolveCombatCard(combat, inst);
    const players = [{ id: p.id, alive: p.alive, connected: true }];
    const targetPlan = cardTargetPlan(def, p.id, combat.enemies, players, { solo: true });
    const chargedEnemyTarget = targetPlan.mode === 'friendly'
        && cardNeedsEnemyTargetNow(combat, instanceId);
    const target = targetId == null ? null : findEntity(combat, targetId);
    return roundTimelineView(
        def,
        inst,
        instanceId,
        target && target.alive ? target : null,
        needsEnemyTarget(def) || chargedEnemyTarget,
        0,
    );
}

export const CardNeedsEnemyTargetNow = cardNeedsEnemyTargetNow;
export const CardChoicePlan = cardChoicePlan;
export const CardTimelineViewFor = cardTimelineViewFor;
