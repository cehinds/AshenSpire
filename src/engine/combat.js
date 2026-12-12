import { OwnCardRank } from '../model/cardRank.js';
// The weapon-Poise preview reads the same defence identity as the receipt (a tag under the triangle).
import { CORE2_ACTION_RULES_VERSION } from '../model/core2ActionPolicy.js';
import { InitBandRows, BandsActive } from './bandRows.js';
import { initializeCombatRange, addRangeCosts } from './combatEngagement.js';
import { ownGameProfile } from '../model/ownedGameProfile.js';
import { gameProfileEnemyRatings, GameProfileEnemyLevelMoves } from '../model/gameProfileEnemy.js';
import { snapshotEnemyKnowledgeRules } from '../model/enemyKnowledgeRules.js';
import { startingWeaknesses } from './weaknesses.js';
import { seedElementStatuses } from './elementLightning.js';
import { fixCoreEnabled, snapshotFixCoreRules } from '../model/fixCoreMechanics.js';
import { AttachModifierAmountReader } from './modifierAmountReader.js';
import { ApplyPoolModifiersToEntity } from '../model/entityModifiers.js';
import { initializeFormationOccupancy } from '../model/formationOccupancy.js';
import { chooseZoneCards, hasCardChoice } from './cardZones.js';
import {
    configuredCombat,
    configuredModule,
    setProfileStance,
    profileHandSize,
    profileFallbackDamage,
    freezeProfile,
} from './gameProfileCombat.js';
import {
    combatMatchups,
    combatIntent,
    combatExpansionMatchups,
} from '../content/combatMatchups.js';
import { combatStatusRules } from '../content/combatStatusRules.js';
import { ASHEN_BLIGHT_RULES } from '../content/ashenBlight.js';
import { reactionRulesSnapshot } from '../content/combatCardTraits.js';
import {
    createAshenBlightState,
    effectiveAshenBlightAttributes,
    ashenBlightBonuses,
} from '../model/ashenBlight.js';
import { resolveCombatCard } from './combatExpansion.js';
import * as Control from './combatStatusControl.js';
import * as Blight from './ashenBlight.js';
import { ObserveDispatch } from './dispatchObserver.js';
import { combatExpansionEquipment } from '../content/combatExpansionEquipment.js';
import {
    expandedEquipmentProjection,
    expandedEnemyProjection,
} from './combatExpansionEquipment.js';
import { settleExpandedPools, refreshExpandedLoadout } from './combatExpansionProjection.js';
import { prepareCombatEvade } from './combatMatchups.js';
import { initializeCombatKnowledge, predictEnemyIntent } from './enemyKnowledge.js';
import { deepFreeze } from '../model/registries.js';
import { formationMovePlan } from '../model/formationMovement.js';
// src/engine/combat.js — action queue + turn loop (generic interpreter)
// (SPEC §3.9, §4.1–§4.3, §4.6)
//
// Public API (see docs/ENGINE-API.md):
//   createCombat({ registries, rng, player, enemyIds })  → combat state
//   dispatch(combat, intent)                             → { events }
//   previewCard(combat, cardInstanceId, targetId?)       → resolved numbers
//   previewIntent(combat, enemyInstanceId)               → live intent numbers
//   getEntity(combat, id)                                → entity or null
//
// The engine contains no entity-specific code: all behavior is content data
// composed of the closed primitive sets (design law §3.1(2)).
//
// Headless: no document/window/localStorage/timers.

import * as A from './actions.js';
import * as DebugActions from './debugActions.js';
import * as R from './abilityRiders.js';
import { handRow, scaledCards } from '../model/handRules.js';
import { ApplyMulligan, MULLIGAN_INTENT } from './profileMulligan.js';
import { FALLBACK_HAND_MAX } from '../model/statRows.js';
import { persistentWardMaximum, persistentPoiseMaximum } from '../model/combatRatings.js';
import * as F from './combatRules.js';
import * as Causes from './causeTracking.js';
import * as Reactions from './combatReactions.js';
import {
    emitEvent,
    findEntity,
    evalPredicate,
} from './triggers.js';
import { attachSkillXp } from './skillXp.js';
import { configuredSkillProgression } from '../model/gameProfileProgression.js';
import { gameModule } from '../model/gameProfile.js';
import { resolveCard } from '../model/registries.js';
import { CardEntersPlace, CardPlaces } from '../model/cardPlaces.js';
import { FluxScale } from './elementFlux.js';
import { createPlayerCombatEntity, createEnemyCombatEntity } from '../model/state.js';
import { playerPoiseThresholdReceipt } from '../model/statProjection.js';
import { playerWeightClass } from '../model/combatWeight.js';
import { orderedDrawPile } from '../model/deckRules.js';
export { playerWeightClass };
import {
    resolveSwapCostRule,
    createEquipmentProfileRuleSnapshot,
    runMods,
} from '../model/loadout.js';
// Deck restamping goes through the framework's adopted composition door.
import { limitEnemyIds } from '../model/combatLimits.js';
import { DerivedStatValues } from '../model/derivedStatValues.js';
import {
    syncConfiguredEnemyProperties,
    syncLoadoutProperties,
    syncRelicProperties,
    syncClassProperties,
    syncCompanionProperties,
    syncSigilProperties,
} from './properties.js';
import {
    WaitingOnChoice,
    SettleQueue,
    DrainQueue as drainQueue,
    reactionHooks,
} from './combat/combatQueue.js';
import {
    RollIntents as rollIntents,
    RevalidateEnemyPlans as revalidateEnemyPlans,
    PreviewIntent as previewIntent,
} from './combat/combatIntents.js';
import { TrimEnemyPlanDuringTurn as trimEnemyPlanDuringTurn } from './combat/combatEnemyTurn.js';
import { ResolvedCardPlayCosts as resolvedCardPlayCosts, CardPlayCosts as cardPlayCosts } from './combat/combatCosts.js';
import { debugActionHooks, ForceEnemyMove } from './combat/combatDebug.js';
import { PreviewCard as previewCard, PreviewCardHit as previewCardHit } from './combat/combatPreview.js';
import {
    CardNeedsEnemyTargetNow as cardNeedsEnemyTargetNow,
    CardChoicePlan as cardChoicePlan,
    CardTimelineViewFor as cardTimelineViewFor,
} from './combat/combatCardPlan.js';
import {
    StartPlayerTurn as startPlayerTurn,
    FinishAbilityPlay as finishAbilityPlay,
    DoEndTurn as doEndTurn,
    ResumeEnemyTurn as resumeEnemyTurn,
    DoUseFlask as doUseFlask,
} from './combat/combatTurn.js';
import { DoPlayCard as doPlayCard } from './combat/combatPlay.js';
import { DoSwapArmament as doSwapArmament, DoChangeEquipment as doChangeEquipment } from './combat/combatEquipment.js';
export { cardNeedsEnemyTargetNow };
export { cardChoicePlan };
export { cardTimelineViewFor };
export { previewCard };
export { previewCardHit };
export { ForceEnemyMove };
export { resolvedCardPlayCosts };
export { cardPlayCosts };
export { trimEnemyPlanDuringTurn };
export { previewIntent };
export { WaitingOnChoice };
export { SettleQueue };

// ---------------------------------------------------------------------------
// createCombat
// ---------------------------------------------------------------------------

/**
 * createCombat({ registries, rng, player, enemyIds }) → combat state.
 *
 *   player = { classId, maxHp, hp, deck: [{ instanceId, cardId, upgraded }],
 *              relicIds: [], flasks?: [{ flaskId }] }
 *   enemyIds = [enemy def ids in row order] (instances get ids 'e1', 'e2', ...)
 *
 * Runs the full combat-start sequence (SPEC §4.1(1–2)): enemy HP rolled on
 * stream 'enemyHP', deck shuffled on 'shuffle' with Innate cards on top,
 * combatStart triggers fired, initial intents rolled ('enemyAI'), then the
 * first player turn starts (energy set, 5 drawn, playerTurnStart triggers).
 * Setup events are in combat.eventLog.
 */
export function createCombat({
    registries,
    rng,
    player,
    enemyIds: requestedEnemyIds,
    enemyLevels = [],
    enemyLevelSteps = [],
    enemyRows = [],
    hpMult = 1,
    enemyScaling = true,
    enemyStatuses = [],
    playerStatuses = [],
    // Called with the combat after the start statuses settle and before the first intents roll.
    beforeFirstIntents = null,
    // Called after the opening intents and their prep effects have settled, before turn 1 starts.
    afterFirstIntents = null,
    // Called once the opening turn has started (its draw, energy and status decay).
    afterOpeningTurn = null,
    // Every enemy's move damage × this (SPEC §13.3 balance.bossTiers: a boss
    // met at a later tier hits harder). Stamped on each enemy entity, so a
    // snapshot carries it; 1 stamps nothing.
    enemyDamageMult = 1,
    // WHICH SWAP-COST RULE THIS FIGHT IS UNDER (A8). Resolved once here rather
    // than per swap, for the reason `hpMult` is: a fight's rules must not change
    // under the player halfway through it. Omitted resolves to the shipping
    // default, so every existing caller — and every test — keeps the price it
    // already had, and `resolveSwapCostRule(registries, meta)` is the one place
    // his Settings choice is read.
    swapCostRule = null,
    handRules = null,
    breakMeterVersion = null,
    knowledge = null,
    reactionRulesVersion,
    reactionRules = null,
    // SPEC §14.1 Play in deck order: read once by the caller (runCombat.js) and
    // carried on the fight as `orderedDraw`, so a saved fight keeps its rule.
    orderedDraw = false,
    combatExpansionVersion = 1,
    combatExpansionRules = null,
    combatKey = 'headless',
    gameProfile = null,
    rangePolicy = null,
})
{
    // Owner (2026-11-03): a combat never has more than 3 enemies (model/combatLimits.js).
    const enemyIds = limitEnemyIds(requestedEnemyIds);
    if (configuredCombat({ gameProfile }))
    {
        // Keep the existing orchestrator; new profile providers replace legacy v2 extras.
        combatExpansionVersion = 2;
        const reactions = configuredModule({ gameProfile }, 'reactions');
        reactionRulesVersion = reactions && reactions.chainLimit > 0 ? 2 : null;
    }
    // New expanded fights carry reaction rules version 2; null (saved or explicit) stays without reactions.
    const reactionVersion = reactionRulesVersion === undefined
        ? (combatExpansionVersion === 2 ? 2 : null)
        : reactionRulesVersion;
    // Run creation owns derived Mana. Older headless fixtures without a Mana
    // pool get a harmless zero pool; class data is never a fallback authority.
    const maxMana = Number.isFinite(player.maxMana) ? player.maxMana : 0;
    const equipmentProfileRuleSnapshot = player.equipmentProfileRuleSnapshot
        ? structuredClone(player.equipmentProfileRuleSnapshot)
        : createEquipmentProfileRuleSnapshot(registries);
    // THE PLAYER'S POISE VESSEL — his layout twice over ("poise (very skinny
    // bar) under the health bar", D10.4; "should also effect player too", D17
    // q5). The MAX is real: the equipment/relic stagger-threshold receipt,
    // derived from the loadout this fight brings. The VALUE has no writer —
    // dealPoiseDamage refuses non-enemies — so the vessel ships real-but-empty;
    // the mechanics that will move it are dealt elsewhere and are NOT smuggled
    // in with this stamp. An explicit player.poiseMax is the override seam
    // (Law 0 clause 3: an override is data; it is also ?shotMaxPoise's door).
    // A fixture with no loadout gets no vessel — absent, never a lying 0/0 —
    // the same graceful shape the Mana pool takes above.
    const poiseMax = Number.isInteger(player.poiseMax)
        ? player.poiseMax
        : (player.loadout
            ? playerPoiseThresholdReceipt(registries, {
                loadout: player.loadout,
                relics: player.relicIds || [],
                class: player.classId,
                itemUpgradeLevels: player.itemUpgradeLevels || {},
                attributes: player.attributes || null,
                // THE RUN'S OWN RULE TRAVELS WITH IT. Without this the meter is
                // priced from live content while the character sheet shows the
                // snapshot's number, and an Advanced tier override moves one and
                // not the other (Codex, #1217).
                derivedStatRuleSnapshot: player.derivedStatRuleSnapshot || null,
                // …and its level, or a row's `perLevel` never reaches the meter.
                ...(Number.isInteger(player.level) ? { level: { level: player.level } } : {}),
            }).value
            : 0);
    const combat = {
        ...(gameProfile ? { gameProfile: ownGameProfile(gameProfile, freezeProfile) } : {}),
        ...(combatExpansionVersion === 2
            ? {
                combatExpansionVersion,
                combatKey,
                combatExpansionRules: deepFreeze(
                    structuredClone(
                        combatExpansionRules
                            || {
                                matchups: combatExpansionMatchups,
                                statuses: combatStatusRules,
                                ashenBlight: ASHEN_BLIGHT_RULES,
                                equipment: combatExpansionEquipment,
                            },
                    ),
                ),
                allocatedAttributes: structuredClone(
                    player.allocatedAttributes || player.attributes || {},
                ),
            }
            : {}),
        combatMatchupRules: deepFreeze(
            structuredClone(registries.balance?.combatMatchups || combatMatchups),
        ),
        combatIntentRules: deepFreeze(
            structuredClone(registries.balance?.combatIntent || combatIntent),
        ),
        ...(breakMeterVersion === 2 ? { breakMeterVersion: 2 } : {}),
        ...(handRules ? { handRules: structuredClone(handRules), pendingDiscardDraw: 0 } : {}),
        ...(reactionVersion >= 1 && combatExpansionVersion === 2
            ? {
                reactionRulesVersion: reactionVersion,
                ...(reactionVersion === 2
                    ? { reactionRules: reactionRulesSnapshot(reactionRules) }
                    : {}),
            }
            : {}),
        registries,
        equipmentProfileRuleSnapshot,
        // Carried from the run so a mid-combat swap can restamp against the quota
        // the run was BORN with. Absent for a headless fixture with no run behind
        // it, which is the one case a replan is the right answer.
        removedAttackSlotIds: structuredClone(player.removedAttackSlotIds || []),
        sideboardedEquipmentCardIds: structuredClone(player.sideboardedEquipmentCardIds || []),
        // A Sealed/Draft deck's fight: its swap door deals no lent cards (cardRemoval.js).
        ...(player.poolDeck === true ? { poolDeck: true } : {}),
        ...(player.startingDeckDeployed === true ? { startingDeckDeployed: true } : {}),
        equipmentAttackSlotCount: Number.isFinite(player.equipmentAttackSlotCount)
            ? player.equipmentAttackSlotCount
            : undefined,
        // Namespaced item tiers are the sole current authority. The legacy armament
        // map is accepted only at the load/migration door, never written here.
        itemUpgradeLevels: structuredClone(player.itemUpgradeLevels || {}),
        // What a smith did to the run's item mounts (cardMounts.js), carried for
        // the same reason the quota above is: the swap door below builds a
        // synthetic run with `deck: []`, and without this an extracted art would
        // be re-minted from the item's authoring mid-fight. Read only in combat —
        // no smith works during a fight — so a plain copy is the whole contract.
        itemMounts: structuredClone(player.itemMounts || {}),
        equipmentPoolDeficits: player.equipmentPoolDeficits
            ? { ...player.equipmentPoolDeficits }
            : {
                hp: Math.max(0, player.maxHp - player.hp),
                mana: Math.max(0, maxMana - (player.mana ?? maxMana)),
                stamina: Math.max(
                    0,
                    (player.maxStamina || 0) - (player.stamina ?? player.maxStamina ?? 0),
                ),
            },
        equipmentChanged: false,
        rng,
        turn: 0,
        phase: 'setup', // 'player' | 'enemy' | 'ended'
        result: null, // null | 'victory' | 'defeat'
        // THE HAND SIZE IS A STAT ROW (ruleset 7). A fight handed no hand rules —
        // an old headless fixture — keeps the retired fallback it always had.
        handMax: handRules
            ? scaledCards(handRow(handRules, 'handSize'), player.attributes, player.level)
            : FALLBACK_HAND_MAX,
        // The character level a row's `perLevel` reads, for the hand and ratings.
        ...(Number.isInteger(player.level) ? { characterLevel: player.level } : {}),
        drawPerTurn: player.drawPerTurn,
        player: createPlayerCombatEntity({
            classId: player.classId,
            ...(player.classUnequipped ? { classUnequipped: true } : {}),
            maxHp: player.maxHp,
            hp: player.hp,
            maxMana,
            mana: player.mana != null ? player.mana : maxMana,
            maxStamina: player.maxStamina,
            stamina: player.stamina,
            relicIds: player.relicIds || [],
            flasks: player.flasks || [],
            flaskCharges: player.flaskCharges || null,
            energyMax: player.energyMax,
            drawPerTurn: player.drawPerTurn,
            poiseMax,
            damageBySchoolAdd: player.damageBySchoolAdd || {},
            itemUpgradeLevels: player.itemUpgradeLevels || {},
            // The skill feats' critical-hit rules (SPEC §13.4o), carried on the
            // player so a saved fight keeps the rules it was born with.
            ...(Array.isArray(player.critRules) && player.critRules.length
                ? { critRules: structuredClone(player.critRules) }
                : {}),
        }),
        enemies: [],
        // The SAME object the run holds, not a copy: equipment changed mid-fight is
        // still changed when the fight ends.
        loadout: player.loadout || null,
        attributes: player.attributes ? { ...player.attributes } : null,
        // The scale those attributes were made on: the dodge's Dexterity centre.
        attributeMode: player.attributeMode || null,
        // Carried for the same reason the attributes are: every mid-fight
        // restamp of the Poise vessel must read the rule this run was born with.
        derivedStatRuleSnapshot: player.derivedStatRuleSnapshot || null,
        // The run's skill ledger, read by the progression predicates
        // (triggers.js skillLevelAtLeast / classLevelAtLeast). A copy: combat
        // never writes it.
        skills: player.skills ? structuredClone(player.skills) : {},
        // The core card's picked tree nodes (plan phase 5b), mounted with the class.
        coreTags: Array.isArray(player.coreTags) ? [...player.coreTags] : [],
        // SPEC §14.3: the run's consumable counts, copied — a revive token spends
        // from this copy (engine/actions.js) and the run's owner settles it back
        // at combat end (runCombatEnd). Null for a fight handed none (a headless
        // fixture), whose end then leaves a run's counts alone.
        consumables: player.consumables && typeof player.consumables === 'object'
            ? { ...player.consumables }
            : null,
        // …and the companions travelling with the run, mounted below like relics.
        companions: Array.isArray(player.companionIds) ? [...player.companionIds] : [],
        // SPEC §14.4: a copy of the run's sigil slots. A sigil set into a slot of
        // an equipped armament mounts with it (syncLoadoutProperties).
        sigilSlots: player.sigilSlots && typeof player.sigilSlots === 'object'
            ? structuredClone(player.sigilSlots)
            : {},
        // SPEC §15.4: the legendary sigils attuned, mounted below like relics.
        attunedSigils: Array.isArray(player.attunedSigils) ? [...player.attunedSigils] : [],
        swapCostRule: swapCostRule || resolveSwapCostRule(registries, null),
        swapsLeft: 0,
        piles: { draw: [], hand: [], discard: [], exhaust: [] },
        orderedDraw: null, // { order: instanceIds } under Play in deck order (SPEC §14.1)
        queue: [],
        eventLog: [],
        _buffer: null,
        triggerState: new Map(),
        _idCounter: 0,
        _emitDepth: 0,
    };
    if (fixCoreEnabled(combat))
    {
        combat.fixCoreRules = snapshotFixCoreRules(combat);
        if (gameModule(combat, 'effects')?.spellTraditionsVersion === 1)
        {
            combat.fixCoreRules.spellTraditionsVersion = 1;
        }
        else
        {
            delete combat.fixCoreRules.spellTraditionsVersion;
        }
        if (gameModule(combat, 'effects')?.retreatRulesVersion === 1)
        {
            combat.fixCoreRules.retreatRulesVersion = 1;
        }
        else
        {
            delete combat.fixCoreRules.retreatRulesVersion;
        }
        // Stamp v2 only when the run's own profile carries the current rules; a run started on an older profile keeps v1.
        combat.core2ActionRulesVersion = Math.min(
            CORE2_ACTION_RULES_VERSION,
            gameModule(combat, 'effects')?.core2ActionRulesVersion ?? 1,
        );
        if (combat.reactionRulesVersion === 2)
        {
            combat.reactionRules.contactPolicy = 'perHit';
        }
    }
    combat.emit = (type, payload) => emitEvent(combat, type, payload);
    combat._emitEvent = emitEvent;
    // The skill tracks listen to the same bus (plan phase 4a); the receipt they
    // write lives on the combat and reaches the run only through applySkillXp.
    if (!configuredCombat(combat) || configuredSkillProgression(combat))
    {
        attachSkillXp(combat);
    }
    else
    {
        combat.skillXp = {};
    }
    combat.enqueue = (action) => combat.queue.push(action);
    combat.evalPredicate = (pred, pctx) => evalPredicate(combat, pred, pctx);
    AttachModifierAmountReader(combat);
    combat.nextInstanceId = () => `gen${++combat._idCounter}`;
    if (combatExpansionVersion === 2)
    {
        if (!configuredCombat(combat))
        {
            Object.assign(
                combat.player,
                expandedEquipmentProjection(
                    registries,
                    combat.loadout,
                    combat.player.classId,
                    combat.combatExpansionRules.equipment,
                ),
            );
        }
        combat.player.ashenBlight = structuredClone(player.ashenBlight || createAshenBlightState());
        combat.player.attributes = structuredClone(player.attributes || {});
        combat.combatControlRestrictions = entity => Control.controlRestrictions(combat, entity);
        combat.player.combatExpansionVersion = 2;
        combat.player.baseResourceMaxima = structuredClone(
            player.baseResourceMaxima
                || {
                    maxHp: player.maxHp,
                    maxMana: player.maxMana || 0,
                    maxStamina: player.maxStamina || player.energyMax || 0,
                },
        );
        if (!configuredCombat(combat))
        {
            combat.attributes = settleExpandedPools(combat, combat.player).attributes;
        }
        combat.restorationModifierPercent = (entity, kind) =>
            Blight.ashenBlightRestorationPercent(
                combat,
                entity,
                kind,
                String(entity.combatOwnerCycle || 0),
            );
    }

    // Property carriers (engine/properties.js): the loadout's equipped pieces
    // mount their property rules before anything is emitted, so a property hears
    // enemySpawned and combatStart exactly as a relic does.
    syncLoadoutProperties(combat);
    // …and the relics the player carries, whose triggers are property rules too
    // since plan phase 2. Mounted before the first emit for the same reason.
    syncRelicProperties(combat);
    // …and the class card, the core zone's one card (plan phase 5a): its
    // `favored` leaning is a property like any other.
    syncClassProperties(combat);
    // …and the companions travelling with the run (SPEC §14.3): each mounts as a
    // `companion` carrier, its rules its tagging.csv property rows.
    syncCompanionProperties(combat);
    // …and the attuned legendary sigils (SPEC §15.4), held by the run.
    syncSigilProperties(combat);

    // Enemies — HP rolled on stream 'enemyHP' (SPEC §3.11, §4.6). An optional
    // hpMult (Custom Climb difficulty rules) scales the rolled HP after the roll,
    // so the same seed rolls the same base then scales — determinism preserved.
    enemyIds.forEach((enemyId, i) =>
    {
        const def = registries.enemies.get(enemyId);
        let hp = rng.int('enemyHP', def.hp[0], def.hp[1]);
        if (hpMult !== 1)
        {
            hp = Math.max(1, Math.round(hp * hpMult));
        }
        combat.enemies.push(
            createEnemyCombatEntity({
                instanceId: `e${i + 1}`,
                enemyId,
                level: enemyLevels[i],
                hp,
                poiseMax: def.poiseMax,
                arcaneExposure: combat.breakMeterVersion === 1 ? undefined : def.arcaneExposure,
                damageResistanceBySchool: def.damageResistanceBySchool,
                weaknesses: startingWeaknesses(combat, def),
                damageMult: enemyDamageMult,
            }),
        );
        seedElementStatuses(combat, combat.enemies.at(-1), def); // Bedrock for an earth enemy, authored startStatuses (SPEC 4.7)
        if (combatExpansionVersion === 2 && !configuredCombat(combat))
        {
            Object.assign(
                combat.enemies.at(-1),
                expandedEnemyProjection(enemyId, combat.combatExpansionRules.equipment),
            );
        }
        combat.emit('enemySpawned', { targetId: `e${i + 1}`, enemyId });
    });

    initializeFormationOccupancy(combat);
    initializeCombatRange(combat, rangePolicy);
    InitBandRows(combat, enemyRows);
    if (knowledge)
    {
        initializeCombatKnowledge(combat, knowledge);
    }
    else if (fixCoreEnabled(combat))
    {
        initializeCombatKnowledge(combat, { rules: snapshotEnemyKnowledgeRules(registries) });
    }
    if (configuredCombat(combat))
    {
        combat.player.ratings = {
            ar: 0,
            dr: 0,
            pr: 0,
            ward: 0,
            poise: poiseMax,
            ...(player.ratings || {}),
        };
        combat.player.attributes = { ...(player.attributes || {}) };
        const derivedStats = DerivedStatValues(combat, combat.player, combat.player.attributes);
        if (derivedStats)
        {
            combat.player.derivedStats = derivedStats;
        }
        combat.player.ratingSources = structuredClone(
            player.ratingSources || combat.player.ratingSources || [],
        );
        if (player.itemProps && Object.keys(player.itemProps).length)
        {
            combat.player.itemProps = structuredClone(player.itemProps);
        }
        if (fixCoreEnabled(combat))
        {
            combat.player.baseEvasionBonus = player.baseEvasionBonus || 0;
            combat.player.basePrecisionBonus = player.basePrecisionBonus || 0;
            for (const [index, enemy] of combat.enemies.entries())
            {
                const definition = registries.enemies.get(enemy.enemyId);
                enemy.attributes = { ...(definition.attributes || {}) };
                enemy.baseEvasionBonus = definition.baseEvasionBonus || definition.evasionBonus
                    || 0;
                enemy.basePrecisionBonus = definition.basePrecisionBonus
                    || definition.precisionBonus || 0;
                enemy.ratings ||= {
                    ar: definition.ar || 0,
                    dr: definition.dr || 0,
                    pr: 0,
                    ward: definition.ward || definition.poiseMax || 0,
                    poise: definition.poise || definition.poiseMax || 0,
                };
                const { effectiveMaxHp, hpScale, hpStepScale, ...ratings } =
                    gameProfileEnemyRatings(combat, enemy, {
                        actLevelled: Number.isSafeInteger(enemyLevels[index]),
                        levelStep: enemyLevelSteps[index],
                    }) || {};
                Object.assign(enemy, ratings);
                // Its floor step's level cards join its moves on the instance (owner, 2026-11-20); the registry row stays shared and unchanged.
                const levelMoves = GameProfileEnemyLevelMoves(combat, enemy);
                if (levelMoves)
                {
                    enemy.extraMoves = levelMoves;
                }
                // An act-levelled elite or boss (enemies.effectiveLevelHp) takes its level's HP; Custom Climb hpMult still scales it.
                if (Number.isSafeInteger(effectiveMaxHp) && effectiveMaxHp > 0)
                {
                    enemy.hp = enemy.maxHp = hpMult !== 1
                        ? Math.max(1, Math.round(effectiveMaxHp * hpMult))
                        : effectiveMaxHp;
                }
                // An enemy still on its rolled HP gains enemyLevelScaling.hpPerStep per floor step (owner, 2026-11-20), after hpMult; no RNG is drawn.
                else if (enemyScaling && Number.isFinite(hpStepScale) && hpStepScale !== 1)
                {
                    enemy.hp = enemy.maxHp = Math.max(1, Math.round(enemy.maxHp * hpStepScale));
                }
                // Then its tier's HP scale (enemies.hpScaleByTier), on the level HP or the rolled range alike.
                if (enemyScaling && Number.isFinite(hpScale) && hpScale !== 1)
                {
                    enemy.hp = enemy.maxHp = Math.max(1, Math.round(enemy.maxHp * hpScale));
                }
            }
        }
    }
    syncConfiguredEnemyProperties(combat);
    ApplyPoolModifiersToEntity(combat, combat.player, (pred) => evalPredicate(combat, pred, { owner: combat.player }));
    // An enemy's mounted relics and gear move its pools like the player's.
    for (const enemy of combat.enemies)
    {
        ApplyPoolModifiersToEntity(combat, enemy, (pred) => evalPredicate(combat, pred, { owner: enemy }));
    }
    if (combatExpansionVersion === 2)
    {
        for (const entity of [combat.player, ...combat.enemies])
        {
            Control.initializePersistentWard(
                entity,
                configuredCombat(combat) && !fixCoreEnabled(combat)
                    ? 0
                    : persistentWardMaximum(combat, entity),
            );
            Control.initializePersistentPoise(
                entity,
                configuredCombat(combat) && !fixCoreEnabled(combat)
                    ? 0
                    : persistentPoiseMaximum(combat, entity),
            );
        }
    }
    // Deck → draw pile: shuffle (stream 'shuffle'), Innate cards to top (§4.1(1)).
    const deck = (configuredCombat(combat) && !configuredModule(combat, 'cards') ? [] : player.deck)
        .filter((c) => CardEntersPlace(registries, c.cardId, CardPlaces.hand))
        .map((c) => ({
            ...([1, 2].includes(combat.breakMeterVersion)
                ? { breakMeterVersion: combat.breakMeterVersion }
                : {}),
            instanceId: c.instanceId,
            cardId: c.cardId,
            upgraded: !!c.upgraded,
            ...(Array.isArray(c.upgradeSteps) && c.upgradeSteps.length
                ? { upgradeSteps: structuredClone(c.upgradeSteps) }
                : {}),
            ...(Number.isInteger(c.abilityRank) ? { abilityRank: c.abilityRank } : {}),
            ...(c.legacyAbility === true ? { legacyAbility: true } : {}),
            ...(c.abilityOfferId ? { abilityOfferId: c.abilityOfferId } : {}),
            ...(c.rewardReceiptId ? { rewardReceiptId: c.rewardReceiptId } : {}),
            ...(OwnCardRank(c) > 0 ? { rank: c.rank } : {}), // a stored Rank 1 keeps its badge and slots
            ...(Number.isInteger(c.skillBonus) && c.skillBonus > 0
                ? { skillBonus: c.skillBonus }
                : {}),
            ...(c.acquiredAt !== undefined ? { acquiredAt: structuredClone(c.acquiredAt) } : {}),
            // Equipment numbers ride on the instance (model/loadout.js) — copy them in
            // or every card would come back to its bare-handed self at combat start.
            ...(c.mods && c.mods.length ? { mods: [...c.mods] } : {}),
            ...(typeof c.damageSchool === 'string' ? { damageSchool: c.damageSchool } : {}),
            ...(Number.isFinite(c.magicShare) ? { magicShare: c.magicShare } : {}),
            ...(typeof c.physicalDamageType === 'string'
                ? { physicalDamageType: c.physicalDamageType }
                : {}),
            ...(Number.isInteger(c.exposureBuildupPerHit)
                ? { exposureBuildupPerHit: c.exposureBuildupPerHit }
                : {}),
            ...(c.equipmentRole
                ? {
                    equipmentRole: c.equipmentRole,
                    profileId: c.profileId,
                    profileReceipt: c.profileReceipt,
                }
                : {}),
            ...(c.ratingId ? { ratingId: c.ratingId } : {}),
            ...(Number.isFinite(c.ratingValue) ? { ratingValue: c.ratingValue } : {}),
            ...(Number.isFinite(c.ratingCap) ? { ratingCap: c.ratingCap } : {}),
            ...(c.kitRole ? { kitRole: c.kitRole } : {}),
            ...(c.grantedBy ? { grantedBy: c.grantedBy, grantSource: c.grantSource } : {}),
            ...(c.equipmentAttackSlotId ? { equipmentAttackSlotId: c.equipmentAttackSlotId } : {}),
            ...(c.equipmentPlanFingerprint
                ? { equipmentPlanFingerprint: c.equipmentPlanFingerprint }
                : {}),
            ...(c.sourceHand ? { sourceHand: c.sourceHand } : {}),
            ...(c.weaponId ? { weaponId: c.weaponId } : {}),
            ...(c.sourceArmamentId ? { sourceArmamentId: c.sourceArmamentId } : {}),
            ...(Number.isInteger(c.smithingLevel) ? { smithingLevel: c.smithingLevel } : {}),
            ...(c.sourceEquipmentInstanceId
                ? { sourceEquipmentInstanceId: c.sourceEquipmentInstanceId }
                : {}),
        }));
    const isInnate = (card) =>
        configuredCombat(combat)
            ? (resolveCombatCard(combat, card).keywords || []).includes('innate')
            : registries.framework.isInnate(resolveCard(registries, card));
    if (orderedDraw)
    {
        // In deck order, and no `shuffle` value is consumed (SPEC §14.1).
        combat.orderedDraw = { order: deck.map((card) => card.instanceId) };
        combat.piles.draw = orderedDrawPile(deck, isInnate);
    }
    else
    {
        combat.piles.draw = orderedDrawPile(rng.shuffle('shuffle', deck), isInnate);
    }

    if (combatExpansionVersion === 2 && !configuredCombat(combat))
    {
        refreshExpandedLoadout(combat, combat.player, { refreshPoise: false });
        const entry = Blight.rollAshenBlightEncounter(combat, combat.player, combatKey);
        if (entry.terminal)
        {
            combat.turn = 1;
            combat.player.alive = false;
            combat.player.hp = 0;
            combat.phase = 'ended';
            combat.result = 'defeat';
            combat.emit('ashenBlightLost', { targetId: combat.player.id, reason: 'encounter' });
            return combat;
        }
    }
    if (configuredCombat(combat))
    {
        combat.handMax = profileHandSize(combat);
        combat.gameProfileCommands = 0;
        if (!configuredModule(combat, 'stances'))
        {
            for (const entity of [combat.player, ...combat.enemies])
            {
                entity.combatStance = { maneuver: 'neutral' };
            }
        }
    }
    combat.emit('combatStart', {});
    // Optional Custom Climb buffs (generic — statuses are content ids, applied via
    // the same applyStatus opcode content uses, so no entity-specific engine code).
    for (const s of playerStatuses)
    {
        combat.enqueue({
            effect: { op: 'applyStatus', target: 'self', status: s.status, stacks: s.stacks },
            source: combat.player,
            owner: combat.player,
            target: combat.player,
            meta: {},
        });
    }
    for (const enemy of combat.enemies)
    {
        for (const s of enemyStatuses)
        {
            combat.enqueue({
                effect: { op: 'applyStatus', target: 'self', status: s.status, stacks: s.stacks },
                source: enemy,
                owner: enemy,
                target: enemy,
                meta: {},
            });
        }
    }
    drainQueue(combat);
    beforeFirstIntents?.(combat);
    rollIntents(combat, true);
    if (afterFirstIntents)
    {
        drainQueue(combat);
        afterFirstIntents(combat);
    }
    if (!combat.result)
    {
        startPlayerTurn(combat);
    }
    afterOpeningTurn?.(combat);
    return combat;
}

// ---------------------------------------------------------------------------
// dispatch — player intents (closed set for combat: playCard / endTurn / useFlask)
// ---------------------------------------------------------------------------

/**
 * dispatch(combat, intent) → { events } (the events emitted by this intent).
 *
 *   { type: 'playCard', cardInstanceId, targetId?, choice? }   (choice: cardChoicePlan's option id)
 *   { type: 'endTurn' }
 *   { type: 'useFlask', slot, targetId? }
 *
 * Throws on illegal intents (wrong phase, unaffordable card, unknown ids).
 * The action queue drains fully before this returns (SPEC §3.9).
 */
export function dispatch(combat, intent)
{
    return ObserveDispatch(
        combat,
        intent,
        (observed, observedIntent) => Causes.RunCommandCause(
            observed,
            observedIntent,
            () => dispatchIntent(observed, observedIntent),
        ),
    );
}

function dispatchIntent(combat, intent)
{
    if (combat.gameProfile)
    {
        freezeProfile(combat.gameProfile);
    }
    if (configuredCombat(combat))
    {
        combat.emit = (type, payload) => combat._emitEvent(combat, type, payload);
        if (configuredSkillProgression(combat))
        {
            attachSkillXp(combat);
        }
    }
    if (
        !combat._foundationTransaction
        && (configuredCombat(combat) || combat.combatExpansionVersion === 2
            || ['playCard', 'chooseDiscard', 'chooseCards'].includes(intent.type))
    )
    {
        return F.foundationTransaction(combat, (candidate) => dispatch(candidate, intent), {
            advanceAction: ['chooseDiscard', 'chooseCards'].includes(intent.type)
                ? !combat.reactionResume
                : !['predictIntent', 'chooseReaction', 'setReactions'].includes(intent.type),
        });
    }
    if (combat.result)
    {
        throw new Error('Combat is over');
    }
    combat._buffer = [];
    try
    {
        if (combat.pendingReaction && intent.type !== 'chooseReaction')
        {
            throw new Error('Answer the pending reaction first');
        }
        if (!['chooseDiscard', 'chooseCards'].includes(intent.type))
        {
            R.assertNoAbilityChoice(combat);
        }
        switch (intent.type)
        {
            case 'setReactions':
                Reactions.setReactionsEnabled(combat, combat.player, intent.enabled);
                break;
            case 'chooseReaction':
                Reactions.answerReaction(combat, 'player', intent, reactionHooks);
                resumeEnemyTurn(combat);
                break;
            case 'predictIntent':
                predictEnemyIntent(
                    combat,
                    combat.playerKey || 'player',
                    intent.enemyInstanceId,
                    intent.actionSerial,
                    intent.maneuver,
                );
                break;
            case 'debugAction':
                DebugActions.RunDebugAction(combat, intent, debugActionHooks);
                break;
            case 'recoverControl':
            {
                if (combat.phase !== 'player')
                {
                    throw new Error('Recovery requires your turn');
                }
                const result = Control.manualRecovery(combat, combat.player, intent.selections);
                if (!result.ok)
                {
                    throw new Error(result.reason);
                }
                drainQueue(combat);
                break;
            }
            case 'chooseBlightFeat':
            {
                Blight.chooseAshenBlightFeat(combat, combat.player, intent);
                combat.attributes = settleExpandedPools(combat, combat.player).attributes;
                combat.player.attributes = { ...combat.attributes };
                combat.drawPerTurn = combat.player.drawPerTurn;
                if (combat.handRules)
                {
                    combat.handMax = scaledCards(
                        handRow(combat.handRules, 'handSize'),
                        combat.attributes,
                        combat.characterLevel,
                    );
                }
                refreshExpandedLoadout(combat, combat.player);
                break;
            }
            case MULLIGAN_INTENT:
                ApplyMulligan(combat, intent.cardInstanceIds);
                break;
            case 'chooseCards':
                chooseZoneCards(combat, intent.cardInstanceIds);
                drainQueue(combat);
                finishAbilityPlay(combat);
                if (Reactions.restoreReactionQueue(combat) || combat.reactionCursor)
                {
                    resumeEnemyTurn(combat);
                }
                break;
            case 'chooseDiscard':
                R.chooseAbilityDiscard(combat, intent.cardInstanceIds);
                drainQueue(combat);
                finishAbilityPlay(combat);
                if (Reactions.restoreReactionQueue(combat) || combat.reactionCursor)
                {
                    resumeEnemyTurn(combat);
                }
                break;
            case 'moveCharacter':
            {
                const move = formationMovePlan(combat, intent.cell, intent.settings);
                if (!move.ok)
                {
                    throw new Error(move.reason);
                }
                combat.player.energy -= move.cost;
                combat.player.formationCell = move.cell;
                if (move.cost)
                {
                    combat.emit('energySpent', { amount: move.cost });
                }
                combat.emit('characterMoved', {
                    sourceId: combat.player.id,
                    from: move.current,
                    to: move.cell,
                });
                drainQueue(combat);
                break;
            }
            case 'basicAttack':
            {
                if (!configuredCombat(combat) || configuredModule(combat, 'cards'))
                {
                    throw new Error('Basic attack fallback is unavailable');
                }
                if (combat.phase !== 'player')
                {
                    throw new Error('Not your turn');
                }
                const target = combat.enemies.find(enemy =>
                    enemy.id === intent.targetId && enemy.alive
                );
                if (!target)
                {
                    throw new Error('Choose a living enemy');
                }
                const carrier = { combatProfile: { maneuver: 'attack', camp: 'physical' } };
                setProfileStance(combat, combat.player, carrier);
                A.applyAttackDamage(
                    combat,
                    combat.player,
                    target,
                    profileFallbackDamage(combat),
                    [],
                    carrier,
                );
                drainQueue(combat);
                if (!combat.result)
                {
                    doEndTurn(combat);
                }
                break;
            }
            case 'pass':
                if (!configuredCombat(combat))
                {
                    throw new Error('Pass fallback is unavailable');
                }
                doEndTurn(combat);
                break;
            case 'playCard':
                if (configuredCombat(combat) && !configuredModule(combat, 'cards'))
                {
                    throw new Error('Cards are disabled');
                }
                doPlayCard(combat, intent);
                break;
            case 'endTurn':
                doEndTurn(combat, intent.discardIds);
                break;
            case 'useFlask':
                doUseFlask(combat, intent);
                break;
            case 'swapArmament':
                doSwapArmament(combat, intent);
                break;
            case 'changeEquipment':
                doChangeEquipment(combat, intent);
                break;
            default:
                throw new Error(`Unknown combat intent '${intent.type}'`);
        }
        // Not while a choice or reaction holds the queue: re-showing the intent drains it, and the check runs again when it resolves.
        if (
            !combat.result && !combat.pendingReaction && !hasCardChoice(combat)
            && !combat.queue.length
        )
        {
            revalidateEnemyPlans(combat);
        }
        return { events: combat._buffer };
    }
    finally
    {
        combat._buffer = null;
    }
}

// ---------------------------------------------------------------------------
// Previews — the SAME math the engine executes (SPEC §3.13, §4.2)
// ---------------------------------------------------------------------------

export function getEntity(combat, id)
{
    return findEntity(combat, id);
}