// src/engine/combat/combatPreview.js — what a card would do if played now, for faces and hints.

import { RowBenefitStance } from '../../model/stanceTriangle.js';
import { GearRuleTriggered } from '../../model/gearEffects.js';
import { QueueGearTurnGrants } from '../gearHooks.js';
import { previewRangeRoutes } from '../combatEngagement.js';
import { coreStatusPresentation } from '../../model/statusPresentation.js';
import {
    damageReceipt,
    fixCoreEnabled,
    FixCoreCounterStacks,
    FixCoreWeaponPoiseRules,
} from '../../model/fixCoreMechanics.js';
import { PoiseEnabled } from '../../model/simpleCombatFlags.js';
import { WeaponPoiseDamage } from '../../model/weaponPoise.js';
import {
    selectCardVariant,
    PlayConditionEnemies,
    ChoiceModeCard,
} from '../cardBehavior.js';
import {
    configuredCombat,
    PacketFaceSplit,
    HitBreakCarrier,
} from '../gameProfileCombat.js';
import {
    previewCardAttackHit,
    previewTargetFor,
    precisionEntryGrant,
} from '../stanceHit.js';
import { stanceEffectiveness, stanceEntryBonuses } from '../../model/stanceRules.js';
import { combatStatusRules } from '../../content/combatStatusRules.js';
import { resolveCombatCard } from '../combatExpansion.js';
import {
    createExpandedSimulation,
    previewExpandedActions,
    previewExpandedStep,
} from '../combatExpansionActions.js';
import { CounterPreviewAgainst } from '../combatCounterPreview.js';
import {
    tacticalCarrier,
    AuthoredCounterHp,
    counterEffectPreview,
    previewTacticalEffects,
} from '../combatCardTactics.js';
import { setCombatStance } from '../combatMatchups.js';
import {
    damagePreviewState,
    previewDamageHits,
    previewPoiseDrain,
    PreviewStateSnapshot,
    PreviewStateRestore,
} from '../combatDamagePreview.js';
import { SweepSplashTargets, SplashCarrier } from '../stanceBenefits.js';
import { knowledgeIntentProjection } from '../enemyKnowledge.js';
import { deepFreeze } from '../../model/registries.js';
import * as A from '../actions.js';
import { CardChargeRules, NumericStaminaCost } from '../../model/chargedCost.js';
import * as R from '../abilityRiders.js';
import { allowAbilityOnce, EffectKey } from '../abilityRiders.js';
import * as Compose from '../effectCompose.js';
import {
    ComposedEntry,
    COMPOSE_STEP,
    MaxComposeDepth,
    IsComposedOp,
    NO_AMOUNT,
    NO_INDEX,
    NOT_FOUND,
    ONE_ENTRY,
    StepMeta,
    TOP_DEPTH,
} from './composedPreview.js';
import { cardRatingBonus } from '../combatRatings.js';
import { EffectFaceScale } from '../../model/features/statusFace.js';
import * as F from '../combatRules.js';
import { findEntity, evalPredicate } from '../triggers.js';
import { FluxMultiplier } from '../elementFlux.js';
import { cardKind } from '../../model/tree.js';
import { evaluate } from '../../model/formulas.js';
import { computeTokenBindings } from '../../model/validate.js';
import { CardModeEffects } from '../../model/cardChoices.js';
import { DrainQueue as drainQueue } from './combatQueue.js';
import { PreviewIntent as previewIntent } from './combatIntents.js';
import {
    IsVariableCard as isVariableCard,
    NeedsEnemyTarget as needsEnemyTarget,
    EffectiveCost as effectiveCost,
    ResolvedCardPlayCosts as resolvedCardPlayCosts,
    ResolvedCardPriceReceipt as resolvedCardPriceReceipt,
    ActionCardCarrier as actionCardCarrier,
    PreparingPreview as preparingPreview,
} from './combatCosts.js';


// The effect target that names the card's own player.
const SELF_TARGET = 'self';

// The face definition of the chosen mode, from the ungeared variant the play would pay for.
function faceModeDefinition({
    combat,
    inst,
    upcastRanks,
    paidCosts,
    targetId,
    choice,
    selectedChoice,
})
{
    const ungeared = resolveCombatCard(
        combat,
        inst,
        {
            upcastRanks,
            applyGear: false,
        },
    );
    const target = targetId
        ? findEntity(combat, targetId)
        : null;
    const variant = selectCardVariant(combat, ungeared, paidCosts, target);
    return CardModeEffects(ChoiceModeCard(variant, choice, combat), selectedChoice);
}

// Share only proven immutable JSON rule graphs. Custom expansion tables may be
// mutable below a frozen root, so their preview copy must stay fresh.
const provenFrozenStatusRules = new WeakSet();
function deeplyFrozenStatusRules(value, visiting)
{
    if (value === null || typeof value === 'string' || typeof value === 'boolean')
    {
        return true;
    }
    if (typeof value === 'number')
    {
        return Number.isFinite(value);
    }
    if (typeof value !== 'object')
    {
        return false;
    }
    if (provenFrozenStatusRules.has(value))
    {
        return true;
    }
    const proto = Object.getPrototypeOf(value);
    if (
        !Object.isFrozen(value) || (Array.isArray(value)
            ? proto !== Array.prototype
            : proto !== Object.prototype && proto !== null)
        || Object.getOwnPropertySymbols(value).length || visiting?.has(value)
    )
    {
        return false;
    }
    visiting ??= new WeakSet();
    visiting.add(value);
    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value)))
    {
        // Frozen accessors and objects such as Date/Map/Set are not immutable JSON.
        if (
            !Object.hasOwn(descriptor, 'value')
            || !deeplyFrozenStatusRules(descriptor.value, visiting)
        )
        {
            return false;
        }
    }
    visiting.delete(value);
    provenFrozenStatusRules.add(value);
    return true;
}
function frozenStatusRules(source)
{
    return deeplyFrozenStatusRules(source) ? source : deepFreeze(structuredClone(source));
}

/**
 * previewCard(combat, cardInstanceId, targetId?) → resolved numbers for UI:
 * {
 *   cardId, upgraded, name, type,
 *   cost,           // number, or the player's current energy for X-cost
 *   costIsX,
 *   needsTarget,    // true if any effect targets 'enemy' (UI must aim it)
 *   values: [ { op, token, value, hits?, status?, target?, perTarget? } ],
 *   tokens: { tokenName: number }   // for textTemplate substitution
 * }
 *
 * Damage values run through computeAttackDamage (attacker adds/mults +
 * defender mults when a target is given); block through computeBlockGain.
 * perTarget maps every living enemy's instance id → the damage it would take.
 */
function previewCard(
    combat,
    cardInstanceId,
    targetId,
    upcastRanks,
    { rangeRoute = 'advance', rawFace = false, knowledgeView = null, choice = null } = {},
)
{
    if (combat.enemyKnowledge && !combat._knowledgePreview)
    {
        // The player's view of the fight is the same for every card on one unchanged
        // fight, and it is only read from here on (each preview clones it again), so
        // a caller that knows the fight has not moved may hand in a holder to share it.
        let visible = knowledgeView?.visible;
        if (!visible)
        {
            visible = F.candidateState(combat, { detached: true });
            visible._knowledgePreview = true;
            for (const enemy of visible.enemies)
            {
                if (!knowledgeIntentProjection(visible, enemy)?.exact)
                {
                    enemy.intent = { kind: 'unknown', moveId: null };
                    delete enemy.combatStance;
                    // Its stance is unknown, not Idle: the preview prices no stance weakness for it (theme B; live pays the real stance's),
                    // and a stance condition reads it as no stance at all (engine/conditionHandlers.js entityInStance).
                    enemy.combatStanceUnknown = true;
                    delete enemy.combatCounter;
                    delete enemy.pendingMove;
                }
            }
            if (knowledgeView)
            {
                knowledgeView.visible = visible;
            }
        }
        return previewCard(visible, cardInstanceId, targetId, upcastRanks, {
            rangeRoute,
            rawFace,
            choice,
        });
    }
    const inst = combat.piles.hand.find((c) => c.instanceId === cardInstanceId)
        || combat.piles.draw.find((c) => c.instanceId === cardInstanceId)
        || combat.piles.discard.find((c) => c.instanceId === cardInstanceId)
        || combat.piles.exhaust.find((c) => c.instanceId === cardInstanceId);
    if (!inst)
    {
        throw new Error(`Unknown card instance '${cardInstanceId}'`);
    }
    let def = resolveCombatCard(combat, inst, { upcastRanks });
    def = ChoiceModeCard(def, choice, combat);
    def = CardModeEffects(def, def.selectedChoice);
    if (targetId == null && def.playIf && needsEnemyTarget(def))
    {
        targetId = PlayConditionEnemies(combat, def)[0]?.id;
    }
    if (!combat._abilityPreparingPreview)
    {
        const clone = preparingPreview(combat, inst, def, targetId);
        clone._abilityPreparingPreview = true;
        return previewCard(clone, cardInstanceId, targetId, upcastRanks, {
            rangeRoute,
            rawFace,
            choice,
        });
    }
    const p = combat.player;
    const isX = isVariableCard(combat, def);
    const priceReceipt = resolvedCardPriceReceipt(combat, def);
    const paidCosts = priceReceipt.paid;
    def = selectCardVariant(combat, def, paidCosts, targetId ? findEntity(combat, targetId) : null);
    def = CardModeEffects(def, def.selectedChoice);
    // Resolve the same upgraded/ranked variant before combat Gear projection. Face comparisons
    // apply its always-on Gear once, independently of live triggered bonuses and charged effects.
    const faceDefinition = configuredCombat(combat) && combat.gameProfile
        ? faceModeDefinition({
            combat,
            inst,
            upcastRanks,
            paidCosts,
            targetId,
            choice,
            selectedChoice: def.selectedChoice,
        })
        : null;
    const displayCosts = priceReceipt.display;
    const shownCost = configuredCombat(combat) || combat.combatExpansionVersion === 2
        ? paidCosts.energy
        : isX
        ? p.energy
        : effectiveCost(combat, def);
    const target = targetId != null ? findEntity(combat, targetId) : null;
    const allLiving = combat.enemies.filter((e) => e.alive);
    const living = def.targetLimit === undefined
        ? allLiving
        : allLiving.slice(
            0,
            Math.max(
                0,
                evaluate(def.targetLimit, {
                    energySpent: paidCosts.stamina,
                    entities: {
                        self: p,
                        owner: p,
                        player: p,
                        target,
                        enemy: target,
                        allEnemies: allLiving,
                    },
                }),
            ),
        );

    const action = {
        source: p,
        owner: p,
        target: target || (needsEnemyTarget(def) ? living[0] || null : null),
        card: actionCardCarrier(combat, p, def, inst, cardKind(def)),
        meta: {
            energySpent: paidCosts.stamina,
            manaSpent: paidCosts.mana,
            staminaSpent: paidCosts.stamina,
        },
    };

    // Execution enters the accepted card's stance before planning its contacts.
    // Prices above use the current stance; effect values use the prospective one.
    // This combat is already the detached preparing preview, so entry grants and
    // rating changes cannot spend or alter the live fight.
    if (combat.combatExpansionVersion === 2)
    {
        setCombatStance(combat, p, action.card);
    }
    const bindings = computeTokenBindings(def.effects || []);
    const tokenByIndexField = new Map();
    for (const bd of bindings)
    {
        tokenByIndexField.set(`${bd.index}:${bd.field}`, bd.token);
    }

    const values = [];
    const tokens = {};
    const damageSequences = [];
    const charges = R.matchingAbilityCharges(p, action.card, { enemyAvailable: living.length > 0 });
    const chargedEffects = R.abilityChargedEffects(
        def.effects || [],
        charges,
        living.length > 0,
        combat,
    );
    if (chargedEffects !== def.effects)
    {
        if (target && (!target.alive || target.kind !== 'enemy'))
        {
            throw new Error('Buildup charge requires a living enemy target');
        }
        action.target ||= living[0] || null;
    }
    const preparedEffects = previewTacticalEffects(
        combat,
        p,
        action.target,
        action.card,
        chargedEffects,
        action.meta,
    );
    const applied = new Set();
    const expandedPreviewTargets = new Map();
    // One detached run of the fight per enemy the card is aimed at: each composed group is
    // planned on it, then run on it, so the next group meets the Block the last one used.
    const groupRuns = new Map();
    let rejectedDepth = NO_AMOUNT;
    const expandedRow = (enemy, effect, meta) => (
        {
            effect,
            source: p,
            owner: p,
            target: enemy,
            card: action.card,
            meta: {
                ...R.beforeAbilityPlay(combat, p),
                energySpent: shownCost,
                ...meta,
            },
        }
    );
    const expandedPlan = (enemy, actions, heldCharges) => previewExpandedActions(combat, actions, {
        source: p,
        target: enemy,
        carrier: action.card,
        heldCharges,
    });
    const wholeCardPlan = (enemy) =>
    {
        const used = new Set();
        const actions = preparedEffects.map((effect, index) => expandedRow(
            enemy,
            effect,
            { abilityEffectIndex: index },
        ));
        R.AttachInCardOrder(combat, actions, charges, used);
        return expandedPlan(enemy, actions, { charges, applied: [...used] });
    };
    // The children of one composed effect are planned as one group, as the play queues them,
    // each carrying the charge the card order gives it.
    const childGroupPlan = (enemy, group) =>
    {
        if (!groupRuns.has(enemy.id))
        {
            groupRuns.set(enemy.id, createExpandedSimulation(combat));
        }
        const rows = group.effects.map((effect, index) => (
            expandedRow(enemy, effect, group.rowMetas[index])
        ));
        return previewExpandedStep(
            combat,
            groupRuns.get(enemy.id),
            rows,
            {
                source: p,
                target: enemy,
                carrier: action.card,
                heldCharges: { charges, applied: group.heldApplied },
            },
            group.commit,
        );
    };
    const expandedPreview = (enemy, effectIndex, slot = null) =>
    {
        if (!slot && !expandedPreviewTargets.has(enemy.id))
        {
            expandedPreviewTargets.set(enemy.id, wholeCardPlan(enemy));
        }
        if (slot && !slot.group.plans.has(enemy.id))
        {
            slot.group.plans.set(enemy.id, childGroupPlan(enemy, slot.group));
        }
        const planned = slot
            ? slot.group.plans.get(enemy.id)
            : expandedPreviewTargets.get(enemy.id);
        const contacts = planned[slot ? slot.index : effectIndex].filter(contact =>
            contact.id === enemy.id
        );
        const hitDamages = contacts.map(contact => contact.amount);
        return {
            damage: hitDamages[0] || 0,
            hits: hitDamages.length,
            hitDamages,
            totalDamage: hitDamages.reduce((sum, n) => sum + n, 0),
            avoidance: contacts[0]?.receipt?.avoidance,
            damageReceipt: damageReceipt(
                enemy.id,
                contacts.map(contact =>
                    contact.receipt.damageReceipt?.hits?.[contact.index]
                    || contact.receipt.damageReceipt?.hits?.[0]
                ).filter(Boolean),
            ),
        };
    };
    // Preparation adds the charge once to the whole Counter. Its display belongs
    // to the first eligible contact, even if an earlier opcode has no contacts.
    const counterPreviews = new Map();
    // The player once the Counter's immediate defensive effects (its Block, the stance-entry grants) have resolved, on a
    // detached copy through the same queue the live play drains; the return is simulated against this defender.
    let counterProjection;
    const counterDefenseProjection = () =>
    {
        if (counterProjection !== undefined)
        {
            return counterProjection;
        }
        const sim = F.candidateState(combat, { detached: true });
        // The prepared effects, not the printed ones: Counterstrike scales the Block the stacks are read from (SPEC §17).
        for (const effect of preparedEffects)
        {
            if (effect.op === 'damage' || effect.target !== 'self')
            {
                continue;
            }
            sim.queue.push({
                effect,
                source: sim.player,
                owner: sim.player,
                target: sim.player,
                card: action.card,
                meta: { energySpent: shownCost },
            });
        }
        // A Counter's stack grant is synthetic support (prepareTacticalCard arms it only live).
        if (FixCoreCounterStacks(combat))
        {
            sim.queue.push({
                effect: { op: 'gainCounterStacks', target: 'self' },
                source: sim.player,
                owner: sim.player,
                target: sim.player,
                card: action.card,
            });
        }
        drainQueue(sim);
        // The forecast reads the coming enemy phase. A reaction during that phase has no intervening owner turn end.
        if (combat.phase === 'player')
        {
            QueueGearTurnGrants(sim, sim.player, 'end');
            drainQueue(sim);
        }
        return (counterProjection = sim.player);
    };
    // Core 2: the whole HP/Poise return is one computed figure; the authored poiseDamage rows of a Counter never resolve live.
    const coreCounterCard = configuredCombat(combat) && fixCoreEnabled(combat)
        && action.card.combatProfile?.maneuver === 'counter';
    let coreCounterRead;
    // The card's own damage: what the armed Counter holds as its base return (live: payload.hp), plus any charged bonus.
    const counterBaseHp = resolvedTarget =>
    {
        const meta = { energySpent: shownCost };
        const authored = AuthoredCounterHp(combat, p, resolvedTarget, action.card, meta);
        const base = authored
            ? authored.base + authored.rating
            : chargedEffects.reduce((sum, effect) =>
                sum + (effect.op === 'damage'
                    ? counterEffectPreview(combat, p, resolvedTarget, action.card, effect, meta)
                        ?.total || 0
                    : 0), 0);
        return base + Math.max(0, charges.damage + charges.damageEffect);
    };
    const coreCounterReturnRead = () =>
    {
        if (coreCounterRead !== undefined)
        {
            return coreCounterRead;
        }
        const enemyTarget = action.target?.kind === 'enemy' ? action.target : living[0];
        return (coreCounterRead = enemyTarget
            ? CounterPreviewAgainst(
                combat,
                enemyTarget,
                previewIntent(combat, enemyTarget.id),
                action.card,
                counterDefenseProjection(),
                counterBaseHp(enemyTarget),
            )
            : null);
    };
    // The return the card will deal: null when the attack is hidden/unknown (the face keeps the printed amount) or uncovered (no return).
    const coreCounterReturn = () =>
    {
        const read = coreCounterReturnRead();
        return read?.uncovered ? null : read;
    };
    const coreCounterUncovered = () => coreCounterReturnRead()?.uncovered === true;
    let corePoiseRowUsed = false;
    const previewCounter = (resolvedTarget, index) =>
    {
        const key = resolvedTarget?.id || null;
        if (!counterPreviews.has(key))
        {
            const eligible = chargedEffects.map(effect =>
                effect.op === 'damage'
                    ? counterEffectPreview(combat, p, resolvedTarget, action.card, effect, {
                        energySpent: shownCost,
                    })
                    : null
            );
            // Conditional text prints each branch's potential value, like other cards;
            // preparation and charge ownership still use only eligible branches.
            const replies = chargedEffects.map(effect =>
                effect.op === 'damage'
                    ? counterEffectPreview(
                        combat,
                        p,
                        resolvedTarget,
                        action.card,
                        effect,
                        { energySpent: shownCost },
                        { ignoreCondition: true },
                    )
                    : null
            );
            let bonusIndex = eligible.findIndex(reply => reply?.hits > 0);
            if (bonusIndex < 0)
            {
                bonusIndex = chargedEffects.findIndex(effect => effect.op === 'damage');
            }
            const bonus = Math.max(0, charges.damage + charges.damageEffect);
            let coreRead;
            counterPreviews.set(
                key,
                replies.map((reply, effectIndex) =>
                {
                    if (configuredCombat(combat))
                    {
                        // Core 2 (SPEC §17): the return is a fraction of the revealed incoming attack, priced exactly as the live
                        // return is: no attack-rating bonus, no second stance multiplier. Without a revealed attack the face
                        // states the printed amount.
                        coreRead ??= reply && resolvedTarget?.kind === 'enemy'
                            ? CounterPreviewAgainst(
                                combat,
                                resolvedTarget,
                                previewIntent(combat, resolvedTarget.id),
                                action.card,
                                counterDefenseProjection(),
                                counterBaseHp(resolvedTarget),
                            )
                            : null;
                        const read = effectIndex === bonusIndex ? coreRead : null;
                        // Live replaces the card's whole HP payload with the one computed return (SPEC §17), so every other damage row of a
                        // Counter with a known read deals nothing here: the return sits in exactly one row.
                        if (effectIndex !== bonusIndex && reply && coreRead)
                        {
                            return { damage: 0, hitDamages: [], totalDamage: 0, hits: 0 };
                        }
                        // A revealed attack the Counter does not answer deals no return; a hidden one keeps the printed amount.
                        if (read?.uncovered)
                        {
                            return { damage: 0, hitDamages: [], totalDamage: 0, hits: 0 };
                        }
                        const live = read;
                        const hits = previewDamageHits(
                            combat,
                            p,
                            resolvedTarget,
                            live
                                ? live.hp
                                : (reply?.value || 0) + (effectIndex === bonusIndex ? bonus : 0),
                            action.card.tags || [],
                            {
                                ...action.card,
                                combatReaction: true,
                                counterReturnAttack: true,
                                ...(fixCoreEnabled(combat) ? { skipRatingBonus: true } : {}),
                            },
                            live ? 1 : reply?.hits || 0,
                        );
                        // The return's own Poise damage and the Block the Counter adds ride with its HP damage (SPEC §17).
                        return live
                            ? {
                                ...hits,
                                damage: live.hp,
                                hitDamages: [live.hp],
                                totalDamage: live.hp,
                                counterReturn: {
                                    incoming: live.incoming,
                                    hp: live.hp,
                                    poise: live.poise,
                                    block: live.block,
                                    advantaged: live.advantaged,
                                },
                            }
                            : hits;
                    }
                    const hitDamages = Array.from({ length: reply?.hits || 0 }, () => reply.value);
                    if (effectIndex === bonusIndex && bonus)
                    {
                        if (!hitDamages.length)
                        {
                            hitDamages.push(0);
                        }
                        hitDamages[0] += bonus;
                    }
                    return {
                        damage: hitDamages[0] || 0,
                        hitDamages,
                        totalDamage: hitDamages.reduce((sum, amount) => sum + amount, 0),
                    };
                }),
            );
        }
        return counterPreviews.get(key)[index];
    };
    // One detached tactical timeline per prospective target for the whole card.
    // Damage effects execute in authored order, so later effects must see a
    // Counter, Guard, Ward, and rider budget spent by earlier contacts.
    const damagePreviewStates = new Map(
        living.map(enemy => [enemy.id, damagePreviewState(combat, enemy)]),
    );
    let selfBlockGained = 0;
    // Once-per-turn marks the preview spends live in a copy, so the contact plan reads the real ones.
    const oncePreview = { abilityRiders: { once: structuredClone(p.abilityRiders?.once ?? {}) } };
    // A gate reads the card's state as the preview has it now, as the play reads it when it runs.
    // It also sees the Block the card's earlier effects gave the player, which the preview tracks.
    const projectedSelf = (read) =>
    {
        const gained = selfBlockGained;
        p.block = (p.block || NO_AMOUNT) + gained;
        try
        {
            return read();
        }
        finally
        {
            p.block -= gained;
        }
    };
    const gateHolds = (gate, target) => !gate || projectedSelf(() => evalPredicate(
        combat,
        gate,
        {
            owner: p,
            source: p,
            target,
            card: action.card,
            meta: action.meta,
        },
    ));
    // The play takes its card out of the hand before its effects run, so a walk over the hand
    // must not meet it; the card goes back where it was, whatever the read does.
    const withoutPlayedCard = (read) =>
    {
        const hand = combat.piles.hand;
        const at = hand.indexOf(inst);
        if (at === NOT_FOUND)
        {
            return read();
        }
        hand.splice(at, ONE_ENTRY);
        try
        {
            return read();
        }
        finally
        {
            hand.splice(at, NO_AMOUNT, inst);
        }
    };
    // What a rejected composed effect would have changed is put back: the play never visits it.
    const holdPreviewState = () =>
    {
        const appliedBefore = [...applied];
        const onceBefore = structuredClone(oncePreview.abilityRiders.once);
        const gainedBefore = selfBlockGained;
        const stateBefore = living.map(
            enemy => [enemy.id, PreviewStateSnapshot(damagePreviewStates.get(enemy.id))],
        );
        return () =>
        {
            applied.clear();
            appliedBefore.forEach(field => applied.add(field));
            oncePreview.abilityRiders.once = onceBefore;
            selfBlockGained = gainedBefore;
            stateBefore.forEach(([id, snapshot]) =>
            {
                PreviewStateRestore(damagePreviewStates.get(id), snapshot);
            });
        };
    };
    const composedRows = (eff, i, depth, primary) =>
    {
        const steps = depth < MaxComposeDepth(combat)
            ? projectedSelf(() => withoutPlayedCard(
                () => Compose.PlannedChildren(combat, action, eff),
            ))
            : [];
        const children = steps.map(step => step.effect);
        const group = {
            effects: children,
            steps,
            parentIndex: i,
            plans: new Map(),
            commit: rejectedDepth === NO_AMOUNT,
        };
        // The play hands out the charge across the whole sibling list before it runs any child.
        const charged = children.map(child => ({ effect: child, meta: {} }));
        charged.forEach(row => R.attachAbilityCharges(row, charges, applied, combat));
        group.heldApplied = [...applied];
        group.rowMetas = children.map((child, index) => (
            {
                abilityEffectIndex: i,
                ...StepMeta(steps[index]),
                ...charged[index].meta,
            }
        ));
        return children.map((child, index) =>
        {
            const row = previewEffect(
                child,
                i,
                depth + COMPOSE_STEP,
                { group, index, charge: charged[index].meta, step: steps[index] },
            );
            return {
                holds: !row?.skipped,
                row,
            };
        });
    };
    const previewEffect = (eff, i, depth, slot = null) =>
    {
        const nested = depth > TOP_DEPTH;
        if (typeof eff.op !== 'string')
        {
            return null;
        }
        action.previewSelfBlockGained = selfBlockGained;
        const authoredIndex = nested ? NO_INDEX : (def.effects || []).indexOf(chargedEffects[i]);
        const entry = { op: eff.op, target: eff.target || null };
        // A composed child runs against the target and row its step names, as the play does.
        const targetBefore = action.target;
        action.target = slot?.step.target ?? action.target;
        action.effect = eff;
        action.meta = {
            energySpent: paidCosts.stamina,
            manaSpent: paidCosts.mana,
            staminaSpent: paidCosts.stamina,
            abilityEffectIndex: i,
            ...(slot ? StepMeta(slot.step) : {}),
        };
        const primary = firstResolvedTarget(combat, action, eff);
        // A skipped row keeps its potential value but changes nothing the rows after it read.
        const gainedBefore = selfBlockGained;
        const gatedOut = !gateHolds(eff.if, primary)
            || Boolean(eff.oncePerTurn)
                && !allowAbilityOnce(oncePreview, eff.oncePerTurn, action.card, EffectKey(action, eff));
        if (gatedOut)
        {
            entry.skipped = true;
        }
        // Card order decides who takes a charge, as the play does: the children of an earlier
        // composed effect are previewed (and attached) before the effect after them.
        if (slot)
        {
            action.meta = { ...action.meta, ...slot.charge };
        }
        else
        {
            R.attachAbilityCharges(action, charges, applied, combat);
        }
        switch (eff.op)
        {
            case 'damage':
            {
                const attackTags = A.attackTagsFor(action, eff, combat.registries);
                const carrier = action.card;
                const isCounterReply = !nested
                    && action.card.combatProfile?.maneuver === 'counter';
                entry.hits = isCounterReply
                    ? previewCounter(primary, i).hitDamages.length
                    : evalPreview(combat, action, eff.hits != null ? eff.hits : 1, primary);
                entry.perTarget = {};
                entry.perTargetHitDamages = {};
                entry.perTargetPoise = {};
                // Core face (owner, 2026-10-28): the reference enemy's state as this effect meets it, before this effect's own hits drain it.
                // Only damage aimed at an enemy takes it; self and ally damage keep the raw number.
                const faceEnemy = !rawFace && configuredCombat(combat) && fixCoreEnabled(combat)
                        && !isCounterReply && (!primary || primary.kind === 'enemy')
                    ? (target?.kind === 'enemy' && target.alive ? target : allLiving[0])
                    : null;
                // A row whose `if` does not hold now (the Starstone pair: one branch or the other) is priced at its potential value but does not run,
                // so what it would have done to the target (Poise, Block, a break) must not reach the rows after it: its detached state is put back.
                const skipped = gatedOut;
                const restore = skipped
                    ? living.map(e => [e.id, PreviewStateSnapshot(damagePreviewStates.get(e.id))])
                    : [];
                // The upgrade's second target (`otherEnemy`) reaches one enemy other than the aimed one, so only it is quoted.
                const reached = eff.target === 'otherEnemy' ? (primary ? [primary] : []) : living;
                for (const e of reached)
                {
                    const result = isCounterReply
                        ? previewCounter(e, i)
                        : !configuredCombat(combat) && combat.combatExpansionVersion === 2
                        ? expandedPreview(e, i, slot)
                        : previewDamageHits(
                            combat,
                            p,
                            e,
                            evalPreview(combat, action, eff.amount, e)
                                + (action.meta.abilityChargeDamage || 0)
                                + (action.meta.abilityChargeDamageEffect || 0),
                            attackTags,
                            HitBreakCarrier(carrier, eff),
                            entry.hits,
                            damagePreviewStates.get(e.id),
                        );
                    entry.perTarget[e.id] = result.damage;
                    entry.perTargetHitDamages[e.id] = result.hitDamages;
                    if (result.poiseLoss !== undefined)
                    {
                        entry.perTargetPoise[e.id] = {
                            removed: result.poiseLoss,
                            breaks: !!result.poiseBreaks,
                        };
                    }
                    if (primary?.id === e.id && result.counterReturn)
                    {
                        entry.counterReturn = result.counterReturn;
                    }
                    if (primary?.id === e.id)
                    {
                        Object.assign(entry, {
                            value: result.damage,
                            hitDamages: result.hitDamages,
                            totalDamage: result.totalDamage,
                            damageReceipt: result.damageReceipt,
                            ...(configuredCombat(combat)
                                ? {
                                    hitChance: result.hitChance,
                                    uncertain: result.uncertain,
                                    hpLossBounds: result.hpLossBounds,
                                }
                                : {}),
                        });
                    }
                }
                // Owner, 2026-11-14 (Wave 2.5): a Sweep also strikes every other enemy in range at half damage; the quote names what each of them would take.
                if (
                    configuredCombat(combat) && fixCoreEnabled(combat) && !isCounterReply
                    && eff.target !== 'allEnemies' && primary?.kind === 'enemy'
                )
                {
                    const splashed = SweepSplashTargets(combat, p, primary, carrier, living);
                    if (splashed.length)
                    {
                        const splashCarrier = SplashCarrier(combat, p, carrier);
                        entry.splashHitDamages = Object.fromEntries(
                            splashed.map(
                                e => [
                                    e.id,
                                    previewDamageHits(
                                        combat,
                                        p,
                                        e,
                                        evalPreview(combat, action, eff.amount, e)
                                            + (action.meta.abilityChargeDamage || 0)
                                            + (action.meta.abilityChargeDamageEffect || 0),
                                        attackTags,
                                        splashCarrier,
                                        entry.hits,
                                        damagePreviewState(combat, e),
                                    ).hitDamages.map(Math.floor),
                                ],
                            ),
                        );
                    }
                }
                for (const [id, snapshot] of restore)
                {
                    PreviewStateRestore(damagePreviewStates.get(id), snapshot);
                }
                if (entry.value == null && isCounterReply)
                {
                    const result = previewCounter(primary, i);
                    Object.assign(entry, {
                        value: result.damage,
                        hitDamages: result.hitDamages,
                        totalDamage: result.totalDamage,
                    });
                }
                else if (entry.value == null)
                {
                    const base = evalPreview(combat, action, eff.amount, primary)
                        + (action.meta.abilityChargeDamage || 0)
                        + (action.meta.abilityChargeDamageEffect || 0);
                    entry.value = A.computeAttackDamage(
                        combat,
                        p,
                        primary && primary.kind === 'enemy' ? primary : null,
                        base,
                        attackTags,
                        carrier,
                    );
                    entry.hitDamages = Array.from(
                        { length: Math.max(0, Math.floor(entry.hits)) },
                        () => entry.value,
                    );
                    entry.totalDamage = entry.hitDamages.reduce((sum, amount) => sum + amount, 0);
                }
                // An un-aimed face states the card's offensive amount. Target rows
                // retain exact mitigation for inspection and target previews.
                // rawFace: a caller outside a fight (the smithing preview runs a stand-in fight) keeps the raw number.
                if (
                    combat.combatExpansionVersion === 2 && (faceEnemy || !targetId)
                    && !isCounterReply
                )
                {
                    const printedBase = evalPreview(combat, action, eff.amount, null)
                        + (action.meta.abilityChargeDamage || 0)
                        + (action.meta.abilityChargeDamageEffect || 0);
                    // Shown on the card: a whole number, rounded down (owner, 2026-10-18); the chain itself stays exact.
                    entry.faceValue = Math.floor(
                        A.computeAttackDamage(combat, p, null, printedBase, attackTags, carrier, {
                            matchups: false,
                            beforeDefense: true,
                        }),
                    );
                    // Owner, 2026-11-14 (amends the same day's Wave 2 rule): the face is your modified damage: every term of yours (rating, Strength, Weak,
                    // your stance, upgrades, relics) plus the reference enemy's Vulnerable and weakness (an undiscovered one too). Nothing of its DEFENCES
                    // reaches it (Block, Poise, Ward, Barrier, defensive stance, matchup advantage, Evade, Reflect); the target quotes carry those.
                    if (faceEnemy)
                    {
                        const each = Math.max(1, Math.floor(entry.hits));
                        const raw = enemy =>
                            Math.floor(
                                A.computeAttackDamage(
                                    combat,
                                    p,
                                    enemy,
                                    printedBase,
                                    attackTags,
                                    carrier,
                                    { matchups: false, beforeDefense: true, proposal: false },
                                ),
                            );
                        entry.faceValue = raw(faceEnemy);
                        entry.faceHitDamages = Array.from({ length: each }, () => entry.faceValue);
                        entry.value = entry.faceValue;
                        entry.hitDamages = entry.faceHitDamages;
                        entry.totalDamage = entry.faceValue * each;
                        if (eff.target === 'allEnemies')
                        {
                            entry.faceTargetHitDamages = living.map(e =>
                                Array.from({ length: each }, () => raw(e))
                            );
                        }
                    }
                    // The face splits its amount as the contacts do: the card's own damage, then its rating bonus by category.
                    entry.splitBase = Math.max(
                        0,
                        Math.floor(evalPreview(combat, action, eff.amount, null)),
                    );
                    entry.ratingBonus = Math.floor(
                        A.cardRatingDamage(combat, p, carrier, printedBase),
                    );
                    entry.ratingPart = A.ratingBonusPart(combat, carrier);
                    // The physical type the carrier resolved (a lending weapon, or a technique's wielded weapon) names the face's physical part.
                    if (carrier.physicalDamageType)
                    {
                        entry.physicalDamageType = carrier.physicalDamageType;
                    }
                }
                // An element packet hit (owner, 2026-11-19) prints its physical part in {damage} and its magic part in {packet}: the card's authored amount rides on the row.
                if (carrier.magicShare > 0 && carrier.magicShare < 1)
                {
                    entry.packetBase = Math.max(
                        0,
                        Math.floor(evalPreview(combat, action, eff.amount, null)),
                    );
                }
                // Dynamic weapon poise damage when attacking (JSON-configured weapon poise, +20% bow/staff/sceptre, 1.25x Smash, 2x Smash vs Guarding).
                // stagger.poise off: no hit deals Poise, so the face shows none.
                const aimedAtEnemy = !primary || primary.kind === 'enemy';
                const weaponPoiseAimed = !isCounterReply && aimedAtEnemy && PoiseEnabled(combat);
                const weaponPoiseRules = weaponPoiseAimed
                    ? FixCoreWeaponPoiseRules(combat)
                    : null;
                if (weaponPoiseRules)
                {
                    const aimedEnemy = target?.kind === 'enemy' && target.alive
                        ? target
                        : (living.length === 1 ? living[0] : null);
                    const hitCount = Math.max(1, Math.floor(entry.hits || 1));
                    const wp = WeaponPoiseDamage(combat, p, aimedEnemy, carrier, {
                        defending: RowBenefitStance(aimedEnemy?.combatStance) || 'neutral',
                        rules: weaponPoiseRules,
                    });
                    if (wp.amount > 0)
                    {
                        entry.weaponPoise = wp.amount;
                        entry.weaponPoiseBase = wp.baseAmount;
                        entry.weaponPoiseTotal = wp.amount * hitCount;
                        entry.perTargetWeaponPoise = Object.fromEntries(reached.map(e => [
                            e.id,
                            WeaponPoiseDamage(combat, p, e, carrier, {
                                defending: RowBenefitStance(e.combatStance) || 'neutral',
                                rules: weaponPoiseRules,
                            }).amount * hitCount,
                        ]));
                    }
                }
                // #61 M5: when the aimed target's tag-scoped vulnerability matches
                // this hit's tags, name the matched row's tint so the hand can accent
                // the boosted number. Engine states the fact; display reads it.
                if (!isCounterReply && attackTags.length && primary && primary.kind === 'enemy')
                {
                    for (const [sid, inst] of Object.entries(primary.statuses || {}))
                    {
                        if (!inst || (inst.meter ? inst.meter.value : inst.stacks) <= 0)
                        {
                            continue;
                        }
                        const sdef = combat.registries.statuses.get(sid);
                        const tv = sdef && sdef.taggedVulnerability;
                        if (tv && tv.tags.some((t) => attackTags.includes(t)))
                        {
                            entry.boostTint = sdef.tint || null;
                            break;
                        }
                    }
                }
                break;
            }
            case 'block':
            {
                const base = evalPreview(combat, action, eff.amount, primary)
                    + (action.meta.abilityChargeBlock || 0);
                entry.defenseSplit = A.computeSpellDefenseGain(combat, p, base, action.card);
                entry.value = entry.defenseSplit
                    ? entry.defenseSplit.block + entry.defenseSplit.ward
                    : A.computeBlockGain(combat, p, base, action.card);
                const ownBlock = !eff.target || eff.target === SELF_TARGET;
                const ownGain = entry.defenseSplit
                    ? entry.defenseSplit.block
                    : entry.value;
                if (ownBlock)
                {
                    selfBlockGained += ownGain;
                }
                break;
            }
            case 'gainBarrier':
            {
                // Barrier stacks, one per point (SPEC 4.1a); ratings do not scale a stack count.
                const base = evalPreview(combat, action, eff.amount, primary)
                    + (action.meta.abilityChargeBlock || 0);
                entry.value = Math.max(0, Math.floor(base));
                entry.status = 'barrier';
                break;
            }
            case 'gainPoise':
            case 'gainWard':
            {
                entry.value = A.computeMeterGuardGain(
                    combat,
                    p,
                    evalPreview(combat, action, eff.amount, primary),
                    action.card,
                );
                break;
            }
            case 'applyStatus':
            {
                entry.status = eff.status;
                const statusTarget = ['self', 'owner'].includes(eff.target) || !primary
                    ? p
                    : primary;
                entry.value = A.ComputeStatusGrant(
                    combat,
                    action,
                    eff,
                    statusTarget,
                    evalPreview(combat, action, eff.stacks != null ? eff.stacks : 1, primary),
                );
                break;
            }
            case 'heal':
                {
                    const amount = evalPreview(combat, action, eff.amount, primary);
                    entry.value = Math.floor(
                        (amount + cardRatingBonus(combat, p, action.card, 'heal', amount)
                            + (action.meta.abilityChargeHeal || 0))
                            * stanceEffectiveness(combat, p, action.card)
                            * FluxMultiplier(combat, p, action.card),
                    );
                }
                break;
            case 'buildup':
            case 'wardDamage':
            case 'loseHp':
            case 'draw':
            case 'discard':
            case 'removeStatus':
            case 'gainEnergy':
            case 'restoreMana':
            case 'restoreStamina':
            case 'applyReflect':
            case 'poiseDamage':
            case 'addCinders':
            {
                entry.value = evalPreview(
                    combat,
                    action,
                    eff.amount != null ? eff.amount : 1,
                    primary,
                );
                if (eff.op === 'poiseDamage' && coreCounterCard)
                {
                    // The face shows the Poise the return really deals (SPEC §17), once; the authored rows and their conditions do not stack.
                    const read = coreCounterReturn();
                    if (read)
                    {
                        entry.value = corePoiseRowUsed ? 0 : read.poise;
                        corePoiseRowUsed = true;
                    }
                    else if (coreCounterUncovered())
                    {
                        entry.value = 0; // a revealed attack this Counter never answers: no Poise return
                    }
                }
                if (
                    configuredCombat(combat)
                    && (eff.op === 'poiseDamage' || eff.op === 'wardDamage')
                )
                {
                    // Under Core a Poise drain can break Poise mid-card; later hits of this card see the broken target (as live).
                    const hit = eff.target === 'allEnemies'
                        ? living
                        : eff.target === 'enemy' || eff.target == null
                        ? [primary]
                        : [];
                    for (const e of hit)
                    {
                        const state = e?.kind === 'enemy' && damagePreviewStates.get(e.id);
                        if (!state)
                        {
                            continue;
                        }
                        const spent = previewPoiseDrain(
                            combat,
                            p,
                            state,
                            eff,
                            action.card,
                            evalPreview(combat, action, eff.amount != null ? eff.amount : 1, e),
                        );
                        // The quote's "−N Poise" and BREAK read this row too (Wave 3).
                        if (spent > 0)
                        {
                            (entry.perTargetPoise ||= {})[e.id] = {
                                removed: spent,
                                breaks: state.defender.persistentPoise.value === 0,
                            };
                        }
                    }
                }
                break;
            }
            case 'loseMaxHpPct':
            {
                entry.value = evalPreview(combat, action, eff.pct != null ? eff.pct : 0, primary);
                break;
            }
            case 'grantCardCharge':
            {
                for (const field of ['damage', 'manaDiscount', 'block', 'heal', 'break', 'buildup'])
                {
                    const token = tokenByIndexField.get(`${authoredIndex}:${field}`);
                    if (token)
                    {
                        tokens[token] = Math.max(
                            0,
                            evalPreview(combat, action, eff[field], primary),
                        );
                    }
                }
                entry.value = null;
                break;
            }
            default:
                if (IsComposedOp(combat, eff.op))
                {
                    const release = gatedOut ? holdPreviewState() : null;
                    rejectedDepth += gatedOut ? ONE_ENTRY : NO_AMOUNT;
                    ComposedEntry(combat, entry, composedRows(eff, i, depth, primary));
                    rejectedDepth -= gatedOut ? ONE_ENTRY : NO_AMOUNT;
                    release?.();
                    break;
                }
                entry.value = null;
        }
        if (entry.value != null)
        {
            const valueField = eff.op === 'applyStatus'
                ? 'stacks'
                : eff.op === 'loseMaxHpPct'
                ? 'pct'
                : 'amount';
            const token = tokenByIndexField.get(`${authoredIndex}:${valueField}`);
            if (token)
            {
                entry.token = token;
                // Barrier stacks are printed as the Poise they give (owner, 2026-11-15).
                {
                    const shown = entry.faceValue ?? entry.value;
                    tokens[token] = typeof shown === 'number'
                        ? shown * EffectFaceScale(eff, combat)
                        : shown;
                }
                if (eff.op === 'damage' && entry.packetBase !== undefined)
                {
                    const parts = PacketFaceSplit(
                        combat,
                        p,
                        action.card,
                        entry.packetBase,
                        entry.faceValue ?? entry.value,
                    );
                    if (parts)
                    {
                        tokens[token] = parts.physical;
                        tokens.packet = parts.magic;
                        entry.packet = parts.magic;
                    }
                }
                if (entry.defenseSplit)
                {
                    tokens[`${token}.block`] = entry.defenseSplit.block;
                    tokens[`${token}.ward`] = entry.defenseSplit.ward;
                }
                const sequence = entry.faceHitDamages && entry.hits > 0
                    ? entry.faceHitDamages
                    : entry.hitDamages;
                if (
                    eff.op === 'damage' && sequence?.length > 1
                    && sequence.some(amount => amount !== sequence[0])
                )
                {
                    const hitsToken = tokenByIndexField.get(`${authoredIndex}:hits`);
                    if (hitsToken)
                    {
                        damageSequences.push({
                            amountToken: token,
                            hitsToken,
                            hitDamages: sequence,
                            totalDamage: sequence.reduce((sum, amount) => sum + amount, 0),
                        });
                    }
                }
            }
            const hitsToken = tokenByIndexField.get(`${authoredIndex}:hits`);
            if (hitsToken && entry.hits != null)
            {
                tokens[hitsToken] = entry.hits;
            }
        }
        if (gatedOut)
        {
            selfBlockGained = gainedBefore;
        }
        action.target = targetBefore;
        return entry;
    };
    preparedEffects.forEach((eff, i) =>
    {
        const entry = previewEffect(eff, i, TOP_DEPTH);
        if (entry)
        {
            values.push(entry);
        }
    });
    // A Counter with no authored damage effect (a support-only Counter) still returns half the incoming hit under Core 2:
    // the conditional return is read from the revealed attack, independent of any damage opcode.
    const authoredCosts = def.resourceCosts || def.costs || {};
    // profileCardCosts' chain
    const chargeRules = CardChargeRules(combat.registries);
    const authoredSp = authoredCosts.sp ?? NumericStaminaCost(def, undefined, chargeRules);
    // The one computed return (SPEC §17) for any Core Counter, with or without an authored damage opcode: the card face
    // reads it for the HP, Poise and conditional Block rows its effects do not already carry.
    const counterStackGrant = coreCounterCard
        ? A.CounterStacksGranted(
            combat,
            action.card,
            p,
            preparedEffects,
            effect => Math.floor(evalPreview(combat, action, effect.amount, p)),
        )
        : 0;
    let supportCounterReturn = null;
    if (coreCounterCard)
    {
        const read = coreCounterReturn();
        if (read)
        {
            supportCounterReturn = {
                incoming: read.incoming,
                hp: read.hp,
                poise: read.poise,
                block: read.block,
                advantaged: read.advantaged,
            };
        }
        // A Counter against a revealed attack it does not cover (or whose return is spent) will not arm: the face must not fall
        // back to the authored payload as if the intent were merely hidden.
        else if (coreCounterUncovered())
        {
            supportCounterReturn = { uncovered: true };
        }
    }

    const rangeActions = F.cardActions(
        combat,
        { ...def, effects: preparedEffects },
        p,
        action.target,
        action.card,
        action.meta || {},
        null,
    );
    const range = previewRangeRoutes(combat, p, rangeActions, paidCosts, {
        rangeRoute,
        hitPreview: previewCardAttackHit,
    });
    // Owner, 2026-11-14: the cost on the face is the cost the play pays. Preparing a Counter pays no Advance (its range cost is the reaction's,
    // quoted on the prompt when the return fires), so the face of a Counter in hand carries none.
    const advanceOnPlay = action.card.combatProfile?.maneuver === 'counter'
        ? 0
        : range?.routes.find(row => row.id === rangeRoute)?.advanceSp || 0;
    const rangeCosts = advanceOnPlay === 0 && range
        ? paidCosts
        : range?.routes.find(row => row.id === rangeRoute)?.costs || paidCosts;
    return {
        ...(range ? { range, costs: rangeCosts } : {}),
        // The effects the play will run, a charge's added rows included; `values` follow this list (the card face reads it).
        resolvedDefinition: def,
        chargedEffects: preparedEffects,
        combatExpansionVersion: combat.combatExpansionVersion || 1,
        // The rules a face outside combat would read for this player: the profile pin and the always-on attributes (no fight boosts). A live number is
        // compared with that face's number, so only something in the fight (a status, a stance, a triggered effect) colours it.
        ...(configuredCombat(combat) && combat.gameProfile
            ? {
                faceRules: {
                    faceAttributes: combat.player?.liveStats?.base?.attributes
                        ?? combat.player?.attributes,
                    // A saved combat's absent/disabled policy wins over its profile, without sharing mutable combat rules with the face.
                    fixCoreRules: combat.fixCoreRules === undefined
                        ? undefined
                        : structuredClone(combat.fixCoreRules),
                    core2ActionRulesVersion: combat.core2ActionRulesVersion,
                    faceDefinition: structuredClone(faceDefinition),
                    // The source-type context (Codex on PR #2835): an untyped card resolves its armament's type exactly as the run and pile faces do.
                    gameProfile: combat.gameProfile,
                    loadout: combat.loadout,
                    classId: combat.player?.classId,
                    // Owner, 2026-11-18: the always-on gear rules are part of the baseline face; triggered ones are not (they colour in the fight).
                    gearRules: (combat.player?.itemProps?.cardRules || []).filter(rule =>
                        !GearRuleTriggered(rule)
                    ),
                    gearState: { weaponType: combat.player?.itemProps?.mainWeaponType },
                },
            }
            : {}),
        // Information travels with this preview, including custom saved status
        // caps. Clone presentation metadata so a UI reader cannot alter combat.
        combatStatusRules: frozenStatusRules(
            combat.combatStatusRules || combat.combatExpansionRules?.statuses || combatStatusRules,
        ),
        coreStatusAuthority: coreStatusPresentation(combat, def, preparedEffects),
        cardId: inst.cardId,
        upgraded: inst.upgraded,
        ...(inst.upgradeSteps?.length ? { upgradeSteps: inst.upgradeSteps } : {}),
        name: def.name,
        type: def.type,
        cost: shownCost + advanceOnPlay,
        costIsX: isX,
        manaCost: paidCosts.mana,
        ...(priceReceipt.selfFunded ? { displayCosts } : {}),
        // Core 2: whether a rule moved the SP price off the printed one (-1 cheaper, 1 dearer), so the face can mark it.
        ...(configuredCombat(combat) && !isX && Number.isFinite(authoredSp)
                && paidCosts.stamina !== authoredSp
            ? { costShift: Math.sign(paidCosts.stamina - authoredSp) }
            : {}),
        // Affordability keeps the net payment requirement, including restore funding.
        staminaCost: combat.combatExpansionVersion === 2 ? rangeCosts.stamina : shownCost,
        needsTarget: needsEnemyTarget({ ...def, effects: chargedEffects }),
        values,
        ...((() =>
        {
            const wpTotal = values.reduce(
                (sum, row) =>
                    sum
                    + (row.op === 'damage' && row.weaponPoiseTotal > 0
                        ? row.weaponPoiseTotal
                        : 0),
                0,
            );
            return wpTotal > 0 ? { weaponPoise: wpTotal } : {};
        })()),
        ...(supportCounterReturn ? { counterReturn: supportCounterReturn } : {}),
        // The Counter stacks this play grants (the card's own, plus Mail's gain bonus), the way Evade names its grant.
        ...(coreCounterCard && FixCoreCounterStacks(combat) && counterStackGrant > 0
            ? { counterStackGrant }
            : {}),
        tokens,
        damageSequences,
        // Core: the live Precision an entry into this card's stance grants (base + the actor's stat mix); the face prints it.
        ...(fixCoreEnabled(combat) && stanceEntryBonuses(def, combat).precision > 0
            ? {
                entryPrecision: precisionEntryGrant(
                    combat,
                    p,
                    stanceEntryBonuses(def, combat).precision,
                    action.card,
                ),
            }
            : {}),
    };
}

function firstResolvedTarget(combat, action, eff)
{
    try
    {
        // 'randomEnemy' must not consume RNG in a preview — approximate with the
        // first living enemy for display purposes.
        const spec = eff.target === 'randomEnemy' ? 'allEnemies' : eff.target;
        const targets = A.resolveTargets(combat, action, spec);
        return targets[0] || null;
    }
    catch (e)
    {
        return null;
    }
}

// Previews share the exact execution evaluator (SPEC §3.5, §3.13).
function evalPreview(combat, action, value, target)
{
    if (value == null)
    {
        return 0;
    }
    if (typeof value === 'number')
    {
        return Math.floor(value);
    }
    return evaluate(value, previewFormulaCtx(combat, action, target));
}

// Live resolves a card's effects in order, so a later formula (Shield Crash's blockOf self) reads
// the Block its earlier rows gave; the preview reads the same projected self.
function previewFormulaCtx(combat, action, target)
{
    const formulaContext = A.formulaCtxFor(combat, action, target);
    const blockGained = action.previewSelfBlockGained || 0;
    const selfEntity = formulaContext.entities.self;
    if (!blockGained || !selfEntity)
    {
        return formulaContext;
    }
    const projectedSelf = {
        ...selfEntity,
        block: (selfEntity.block || 0) + blockGained,
    };
    const entities = Object.fromEntries(
        Object.entries(formulaContext.entities)
            .map(([key, entity]) => [
                key,
                entity === selfEntity
                    ? projectedSelf
                    : entity,
            ]),
    );
    return {
        ...formulaContext,
        entities,
    };
}

/** The card's hit preview uses the same carrier and d20 rule as execution. */
function previewCardHit(
    combat,
    cardInstanceId,
    targetId,
    upcastRanks,
    { observerId, rangeRoute = 'advance' } = {},
)
{
    const inst = combat.piles.hand.find(card => card.instanceId === cardInstanceId);
    const target = (combat.enemies || []).find(enemy => enemy.id === targetId);
    if (!inst || !target)
    {
        return null;
    }
    const def = resolveCombatCard(combat, inst, { upcastRanks });
    const carrier = tacticalCarrier(
        def,
        { cardId: def.id, instanceId: inst.instanceId, type: def.type },
        combat,
        combat.player,
    );
    const profile = carrier.combatProfile;
    const additionalTargets = profile?.targeting === 'area'
        ? Math.max(0, (combat.enemies || []).filter(enemy => enemy.alive).length - 1)
        : 0;
    const visibleTarget = observerId
        ? previewTargetFor(target, observerId, {
            turn: combat.turn,
            legacySolo: !(combat.players instanceof Map),
        })
        : target;
    const preview = previewCardAttackHit(combat, combat.player, visibleTarget, carrier, {
        additionalTargets,
    });
    const resolved = carrier;
    const range = previewRangeRoutes(
        combat,
        combat.player,
        [{
            source: combat.player,
            target: visibleTarget,
            card: resolved,
            effect: { op: 'damage', target: 'enemy', amount: 0 },
        }],
        resolvedCardPlayCosts(combat, def),
        { rangeRoute, hitPreview: previewCardAttackHit },
    );
    return preview && { ...preview, ...(range ? { range } : {}) };
}

export const PreviewCard = previewCard;
export const PreviewCardHit = previewCardHit;
