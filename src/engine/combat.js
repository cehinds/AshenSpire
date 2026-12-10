import { OwnCardRank } from '../model/cardRank.js';
import { effectLifecycleConfig } from '../content/generated/effectLifecycleConfig.js';
// The weapon-Poise preview reads the same defence identity as the receipt (a tag under the triangle).
import {
    QueueGearTurnGrants,
    QueueGearCardPlayed,
    GearFirstTurnSp,
    RefreshGearItemProps,
} from './gearHooks.js';
import { CORE2_ACTION_RULES_VERSION } from '../model/core2ActionPolicy.js';
import {
    InitBandRows,
    GrantRetreatCard,
    BandsActive,
    BandsPlayerTurnEnd,
} from './bandRows.js';
import {
    initializeCombatRange,
    assertRangeCardEnabled,
    addRangeCosts,
    paidCounterRange,
    rangeCardSourceSnapshots,
} from './combatEngagement.js';
import { ownGameProfile } from '../model/ownedGameProfile.js';
import { PHYSICAL_CHANNEL, PrimaryChannelAttribute } from '../model/attributeCatalog.js';
import { gameProfileEnemyRatings, GameProfileEnemyLevelMoves } from '../model/gameProfileEnemy.js';
import { snapshotEnemyKnowledgeRules } from '../model/enemyKnowledgeRules.js';
import { decayAtTurnStart } from './statuses.js';
import { ElementTurnStart, ElementTurnEnd } from './elementIdentity.js';
import { startingWeaknesses } from './weaknesses.js';
import { seedElementStatuses } from './elementLightning.js';
import { fixCoreEnabled, snapshotFixCoreRules } from '../model/fixCoreMechanics.js';
import { ApplyPoolModifiersToEntity } from '../model/entityModifiers.js';
import { initializeFormationOccupancy } from '../model/formationOccupancy.js';
import {
    proposalCardPlan,
    applyProposalPlan,
    proposalTurn,
    proposalRetained,
} from './proposalStatusRuntime.js';
import { QueueItemTurnStart, QueueItemSkillPlayed, ItemRetainIds } from './itemPropertyHooks.js';
import {
    selectCardVariant,
    PlayConditionEnemies,
    PlayConditionMet,
    ChoiceModeCard,
    Withered,
} from './cardBehavior.js';
import { chooseZoneCards, hasCardChoice, returnHiddenCards } from './cardZones.js';
import {
    configuredCombat,
    configuredModule,
    setProfileStance,
    profileHandSize,
    profileFallbackDamage,
    freezeProfile,
} from './gameProfileCombat.js';
import { decayStanceRoundStart } from './combatMatchups.js';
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
import { enqueueExpandedAction } from './combatExpansionActions.js';
import { ObserveDispatch } from './dispatchObserver.js';
import { combatExpansionEquipment } from '../content/combatExpansionEquipment.js';
import {
    expandedEquipmentProjection,
    expandedEnemyProjection,
} from './combatExpansionEquipment.js';
import {
    settleExpandedPools,
    refreshExpandedLoadout,
    combatEquipmentPoolProjection,
} from './combatExpansionProjection.js';
import {
    prepareTacticalCard,
    enqueueCounterWard,
    wieldedArmament,
} from './combatCardTactics.js';
import {
    ExpireCombatCounterAtTurnStart,
    startTacticalTurn,
    prepareCombatEvade,
} from './combatMatchups.js';
import { NeutralExtraDraw } from './stanceBenefits.js';
import { initializeCombatKnowledge, predictEnemyIntent } from './enemyKnowledge.js';
import { passiveMax, deepFreeze } from '../model/registries.js';
import { formationMovePlan } from '../model/formationMovement.js';
import { cardTargetPlan, assertCardTarget } from '../model/cardTargets.js';
import { reconcileWardBlock } from '../model/blockPresentation.js';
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
import { CardChargeRules, StaminaCostOf } from '../model/chargedCost.js';
import * as R from './abilityRiders.js';
import {
    turnDrawCount,
    endTurnCardFate,
    validateDiscardChoice,
    applyDiscardChoice,
    returnUnplayedCards,
} from './handRules.js';
import { handRow, scaledCards } from '../model/handRules.js';
import { FALLBACK_HAND_MAX } from '../model/statRows.js';
import { clearMeterGuards } from './combatRatings.js';
import {
    ChangeAttribute,
    ClearTurnAttributeBoosts,
    LiveEquipmentPoolMaximum,
    RecomputeLiveStats,
    RestoreLiveStats,
    ShiftLiveEquipmentPools,
} from './liveStats.js';
import { persistentWardMaximum, persistentPoiseMaximum } from '../model/combatRatings.js';
import * as F from './combatRules.js';
import * as Causes from './causeTracking.js';
import * as Reactions from './combatReactions.js';
import * as Rounds from './combatRoundsAdapter.js';
import { clearEnemyReactionRolls } from './enemyReactions.js';
import {
    emitEvent,
    fireOwnerHooks,
    findEntity,
    hasEventTriggers,
    evalPredicate,
} from './triggers.js';
import { attachSkillXp } from './skillXp.js';
import { configuredSkillProgression } from '../model/gameProfileProgression.js';
import { gameModule } from '../model/gameProfile.js';
import * as S from '../framework/statusSemantics.js';
import { resolveCard, passiveSum, passiveMult } from '../model/registries.js';
import {
    FluxAfterPlay,
    ClearFlux,
    FluxScale,
} from './elementFlux.js';
import { cardKind } from '../model/tree.js';
import {
    createPlayerCombatEntity,
    createEnemyCombatEntity,
    stampPlayerPoiseMax,
} from '../model/state.js';
import { playerPoiseThresholdReceipt } from '../model/statProjection.js';
import { playerWeightClass } from '../model/combatWeight.js';
import { orderedDrawPile } from '../model/deckRules.js';
export { playerWeightClass };
import {
    canSwap,
    canEquip,
    cycleSet,
    equipPiece,
    ownership,
    swapCostFor,
    resolveSwapCostRule,
    createEquipmentProfileRuleSnapshot,
    runMods,
    EQUIPMENT_POOL_FIELDS,
    moveEquipmentPool,
} from '../model/loadout.js';
// Deck restamping goes through the framework's adopted composition door.
import { stampDeck, reconcileGrantedCardsInCombat } from '../framework/deckComposition.js';
import { limitEnemyIds } from '../model/combatLimits.js';
import { DerivedStatValues } from '../model/derivedStatValues.js';
import { cardChoice, assertCardChoice, CardModeEffects } from '../model/cardChoices.js';
import { chargeFlaskId } from '../model/gracerefill.js';
import {
    syncConfiguredEnemyProperties,
    syncLoadoutProperties,
    syncRelicProperties,
    syncClassProperties,
    syncCompanionProperties,
    syncSigilProperties,
    propertyMountsOf,
} from './properties.js';
import {
    WaitingOnChoice,
    SettleQueue,
    DrainQueue as drainQueue,
    reactionHooks,
    LinkCardPlay,
} from './combat/combatQueue.js';
import {
    RollIntents as rollIntents,
    RevalidateEnemyPlans as revalidateEnemyPlans,
    PreviewIntent as previewIntent,
} from './combat/combatIntents.js';
import { TrimEnemyPlanDuringTurn as trimEnemyPlanDuringTurn, EnemyPhase as enemyPhase } from './combat/combatEnemyTurn.js';
import {
    IsVariableCard as isVariableCard,
    NeedsEnemyTarget as needsEnemyTarget,
    ResolvedCardPlayCosts as resolvedCardPlayCosts,
    PlayCosts as playCosts,
    CardPlayCosts as cardPlayCosts,
    ActionCardCarrier as actionCardCarrier,
    ManeuverOf as maneuverOf,
    PreparingPreview as preparingPreview,
} from './combat/combatCosts.js';
import { debugActionHooks, ForceEnemyMove } from './combat/combatDebug.js';
import { PreviewCard as previewCard, PreviewCardHit as previewCardHit } from './combat/combatPreview.js';
export { previewCard };
export { previewCardHit };
export { ForceEnemyMove };
export { resolvedCardPlayCosts };
export { cardPlayCosts };
export { trimEnemyPlanDuringTurn };
export { previewIntent };
export { WaitingOnChoice };
export { SettleQueue };

const ETHEREAL_KEYWORD = 'ethereal';

// A Retain property weighs a card by its Stamina and Mana price.
// Ethereal cards are never kept.
function retainWorth(combat, card)
{
    const def = resolveCombatCard(combat, card);
    if ((def.keywords || []).includes(ETHEREAL_KEYWORD))
    {
        return null;
    }
    const stamina = Number(StaminaCostOf(def, CardChargeRules(combat.registries))) || 0;
    return stamina + (Number(def.manaCost) || 0);
}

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
                else if (Number.isFinite(hpStepScale) && hpStepScale !== 1)
                {
                    enemy.hp = enemy.maxHp = Math.max(1, Math.round(enemy.maxHp * hpStepScale));
                }
                // Then its tier's HP scale (enemies.hpScaleByTier), on the level HP or the rolled range alike.
                if (Number.isFinite(hpScale) && hpScale !== 1)
                {
                    enemy.hp = enemy.maxHp = Math.max(1, Math.round(enemy.maxHp * hpScale));
                }
            }
        }
    }
    syncConfiguredEnemyProperties(combat);
    ApplyPoolModifiersToEntity(combat, combat.player, (pred) => evalPredicate(combat, pred, { owner: combat.player }));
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
// Turn loop (SPEC §4.1 — order contractual)
// ---------------------------------------------------------------------------

function startPlayerTurn(combat)
{
    combat.turn += 1;
    returnHiddenCards(combat);
    if (!fixCoreEnabled(combat))
    {
        decayStanceRoundStart(combat);
    }
    clearEnemyReactionRolls(combat);
    // A `thisTurn` boost gained during the enemy phase (a Reaction) ends with that turn, so it is gone before the player acts.
    S.ClearTurnBoosts(combat, combat.player);
    combat.phase = 'player';
    const p = combat.player;
    ElementTurnStart(combat, p); // element identity (W25): Burn explosion, Chill, Freeze and Shock, read before the statuses decay
    decayAtTurnStart(combat, p);
    R.beginAbilityTurn(p);
    delete p.combatRetainedCards;
    delete p.combatRetainAllowances;
    p.counters.cardsPlayedThisTurn = 0;
    if (combat.gameProfile?.modules?.gear?.typeEffectsVersion === 1)
    {
        p.counters.spellsPlayedThisTurn = 0;
    }
    const eqcfg = combat.registries.balance.equipment || {};
    combat.swapsLeft = eqcfg.swapCostKind === 'allowance' ? eqcfg.swapAllowancePerTurn || 0 : 0;

    // (2) Lose all block — unless modified (generic 'retainBlock' modifier;
    // a 'blockCap' modifier clamps what is kept).
    if (!S.getFlag(combat, p, 'retainBlock'))
    {
        p.block = Math.min(
            p.block,
            Math.max(
                proposalRetained(combat, p),
                passiveMax(
                    combat.registries,
                    p.relicIds,
                    'retainBlockUpTo',
                    propertyMountsOf(combat, p),
                ),
            ),
        );
    }
    else
    {
        const cap = S.getCap(combat, p, 'blockCap');
        if (cap != null)
        {
            p.block = Math.min(p.block, cap);
        }
    }
    reconcileWardBlock(p);
    if (p.earthBlock)
    {
        p.earthBlock = Math.min(p.earthBlock, p.block);
    }
    // Poise and Ward guards (gainPoise / gainWard) expire with Block; no
    // retainBlock-style modifier keeps them.
    clearMeterGuards(p);
    ExpireCombatCounterAtTurnStart(combat, p);
    if (combat.combatExpansionVersion === 2)
    {
        const protection = startTacticalTurn(combat, p);
        if (protection.block)
        {
            A.gainBlock(combat, p, protection.block, {
                skipRatingBonus: true,
                logSource: 'defendStance',
            });
        }
        if (protection.barrier)
        {
            A.gainBarrier(combat, p, protection.barrier, {
                skipRatingBonus: true,
                logSource: 'defendStance',
            });
        }
        Blight.beginAshenBlightCycle(combat, p, String(p.combatOwnerCycle));
    }
    QueueItemTurnStart(combat, p); // W25 step 6: Block and a Poise guard from the player's item properties
    QueueGearTurnGrants(combat, p, 'start'); // owner, 2026-11-18: gear grants at the start of your turn

    // Set energy to base (relics that add energy hook playerTurnStart) — less
    // what a Stagger took (plan phase 8): the loss is owed to the next turn only.
    p.energy = Math.max(0, p.energyMax - (p.pendingActionLoss || 0));
    if (combat.turn === 1)
    {
        p.energy = Math.max(0, p.energy + GearFirstTurnSp(p)); // Encumbered: -1 SP on your first turn
    }
    if (configuredCombat(combat))
    {
        combat.gameProfileCommands = 0;
        const resources = configuredModule(combat, 'resources');
        if (!resources?.include?.includes('sp'))
        {
            p.energy = 0;
        }
        if (resources?.manaPerTurn)
        {
            p.mana = Math.min(p.maxMana, p.mana + resources.manaPerTurn);
        }
    }
    combat.equipmentPoolDeficits.stamina = p.energyMax - p.energy;
    p.pendingActionLoss = 0;

    // Draw.
    // Owner, 2026-11-14 (Wave 2.5): a player holding no stance draws one extra card (stanceBenefits.js). It sits above the hand cap for this turn;
    // turnDrawCount sets the cap again at the next turn start.
    const baseDraw = Math.max(
        1,
        turnDrawCount(combat)
            - (combat.combatExpansionVersion === 2 && combat.turn === 1
                ? (Blight.ashenBlightBonuses(p).openingHandPenalty || 0)
                : 0),
    );
    const restDraw = NeutralExtraDraw(combat, p, combat.turn);
    if (restDraw > 0)
    {
        combat.handMax += restDraw;
    }
    GrantRetreatCard(combat); // rows (W25-BANDS): a retreat weapon puts a free Retreat card in hand first, so it holds a hand slot and the draw fills the rest
    A.drawCards(combat, baseDraw + restDraw);

    // playerTurnStart triggers + owner-relative status/stance hooks.
    combat.emit('playerTurnStart', { turn: combat.turn });
    const { targets: lifecycleTargets } = effectLifecycleConfig;
    for (const recurring of p.recurringBuffs || [])
    {
        for (const eff of recurring.effects || [])
        {
            const needsEnemy = eff.target
                && eff.target !== lifecycleTargets.self
                && eff.target !== lifecycleTargets.owner;
            const fallbackEnemy = (combat.enemies || []).find((enemy) => enemy.alive);
            const resolvedTarget = needsEnemy
                ? (fallbackEnemy || p)
                : p;
            combat.enqueue({
                effect: eff,
                source: p,
                owner: p,
                target: resolvedTarget,
                meta: { recurring: true, cardId: recurring.cardId },
            });
        }
    }
    proposalTurn(combat, p, 'start');
    fireOwnerHooks(combat, p, 'ownerTurnStart');
    drainQueue(combat);
    if (combat.combatExpansionVersion === 2 && !combat.result)
    {
        Control.recoverStatusesAtOwnerStart(combat, p, { cycle: p.combatOwnerCycle });
        Control.sleepRestoration(combat, p);
        p.energy = Math.max(0, p.energy - Control.consumeControlActionLoss(combat, p));
    }
}

function endPlayerTurn(combat, discardIds = [])
{
    const p = combat.player;
    const preserveLockedHand = Control.controlRestrictions(combat, p).locked;

    // (4) playerTurnEnd triggers first…
    combat.emit('playerTurnEnd', { turn: combat.turn });
    BandsPlayerTurnEnd(combat); // rows (W25-BANDS): one turn end of the Advance is spent
    proposalTurn(combat, p, 'end');
    fireOwnerHooks(combat, p, 'ownerTurnEnd');
    QueueGearTurnGrants(combat, p, 'end'); // owner, 2026-11-18: gear grants at the end of your turn
    drainQueue(combat);
    ElementTurnEnd(combat, p); // element identity (W25): Necrotic build-up
    if (combat.result)
    {
        return;
    }

    // …then each card still in hand fires its authored `onTurnEndInHand` effect
    // list (e.g. Guilt: lose 1 HP, SPEC §5.2). Content owns the numbers; the
    // engine only walks the hand, before the hand is discarded.
    let inHandFired = false;
    for (const card of [...combat.piles.hand])
    {
        const hook = resolveCombatCard(combat, card).onTurnEndInHand;
        if (!Array.isArray(hook) || !hook.length)
        {
            continue;
        }
        for (const eff of hook)
        {
            combat.enqueue({
                effect: eff,
                source: p,
                owner: p,
                target: p,
                meta: {
                    cardInstanceId: card.instanceId,
                    cardId: card.cardId,
                    trigger: 'turnEndInHand',
                },
            });
        }
        inHandFired = true;
    }
    if (inHandFired)
    {
        drainQueue(combat);
        if (combat.result)
        {
            return;
        }
    }

    S.ClearTurnBoosts(combat, p);
    ClearTurnAttributeBoosts(combat, p);
    ClearFlux(combat, p); // elemental flux ends with the player's turn (W25-F)
    // …then player status decay (perTurnEnd statuses −1 stack at owner's turn end)…
    S.decayAtTurnEnd(combat, p);

    // Stamina refills at turn start.
    p.counters.staminaSpentThisTurn = 0;

    // …then refresh ordinary cards, keeping Retain; Ethereal cards exhaust. The
    // fate of each card is the framework's call (src/framework/lifecycle.js);
    // this engine only moves the card and emits the receipt.
    // W25 step 6: a Retain property keeps its dearest cards (never Ethereal ones) through the discard.
    const kept = ItemRetainIds(combat, p, (card) => retainWorth(combat, card));
    if (kept.length)
    {
        p.combatRetainedCards = [...(p.combatRetainedCards || []), ...kept];
    }
    applyDiscardChoice(combat, discardIds);
    if (Reactions.usesReactions(combat))
    {
        combat.reactionHandCleanup = { preserveLockedHand };
        if (combat.combatExpansionVersion === 2)
        {
            Control.endControlTurn(combat, p, combat.controlRecoveryChoice);
        }
        return;
    }
    finishPlayerHand(combat, preserveLockedHand);
}

function finishPlayerHand(combat, preserveLockedHand = false)
{
    const p = combat.player;
    const keep = [];
    const toDiscard = [];
    const toExhaust = [];
    for (const card of combat.piles.hand)
    {
        if (preserveLockedHand && combat.combatExpansionVersion === 2)
        {
            keep.push(card);
            continue;
        }
        const fate = endTurnCardFate(combat, card);
        if (fate === 'keep')
        {
            keep.push(card);
        }
        else if (fate === 'exhaust')
        {
            toExhaust.push(card);
        }
        else
        {
            toDiscard.push(card);
        }
    }
    if (combat.combatExpansionVersion === 2 && !combat.reactionHandCleanup)
    {
        Control.endControlTurn(combat, p, combat.controlRecoveryChoice);
    }
    combat.piles.hand = keep;
    for (const card of toExhaust)
    {
        combat.piles.exhaust.push(card);
        combat.emit('cardExhausted', {
            cardInstanceId: card.instanceId,
            cardId: card.cardId,
            reason: 'ethereal',
        });
    }
    returnUnplayedCards(combat, toDiscard);

    // Unspent energy is lost.
    p.energy = 0;
    drainQueue(combat);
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

/**
 * doSwapArmament — cycle a hand to another of its sets, mid-fight.
 *
 * Everything about the price is data (balance.equipment): what it costs, what
 * currency it costs in, whether the turn ends, and whether the cards already
 * in your hand are rewritten or only the ones you draw next. The engine's part
 * is small on purpose — it charges the price and re-stamps piles.
 */
function doSwapArmament(combat, { slotId, setIndex })
{
    if (combat.phase !== 'player')
    {
        throw new Error('Armaments can only be swapped on your turn');
    }
    const cfg = combat.registries.balance.equipment || {};
    if (!cfg.enabled)
    {
        throw new Error('Equipment is disabled');
    }
    if (!combat.loadout)
    {
        throw new Error('This combat has no loadout');
    }

    const allowed = canSwap(combat.registries, slotId, { inCombat: true });
    if (!allowed.ok)
    {
        throw new Error(allowed.reason);
    }

    const p = combat.player;
    // THE PRICE IS DERIVED, NOT READ (A8). `cfg.swapCost` is one rung of a chain
    // now — the default — and which rungs are live is `combat.swapCostRule`, a row
    // of `balance.equipment.swapCostRules` resolved once at createCombat from his
    // Settings choice. The whole derivation comes back so the throw can name the
    // real number and the event can carry it; the relic half is summed here
    // because relic passives are this file's vocabulary (see `effectiveCost`
    // below, same shape) and model/loadout.js must not import back into
    // model/registries.js.
    const price = swapCostFor(combat.registries, {
        rule: combat.swapCostRule,
        loadout: combat.loadout,
        classId: p.classId,
        slotId,
        setIndex,
        relicDelta: passiveSum(
            combat.registries,
            p.relicIds,
            'swapCostDelta',
            {},
            propertyMountsOf(combat, p),
        ),
    });
    if (cfg.swapCostKind === 'allowance')
    {
        if ((combat.swapsLeft || 0) < 1)
        {
            throw new Error('No swaps left this turn');
        }
    }
    else if (p.energy < price.cost)
    {
        throw new Error(`Swapping costs ${price.cost} Stamina`);
    }

    // THE LADDER BINDS HERE TOO (#90, Vira's gate), and combat has no profile —
    // `createCombat` is handed registries, rng, player and enemies, and nothing
    // that knows which rungs have been earned. So the bound here is
    // `openedSets(meta: {})`, which is "one, plus whatever this loadout is already
    // holding": in a fight you cycle between the sets you BROUGHT, and what you
    // brought is in the loadout.
    //
    // THIS MAKES THE ENGINE AGREE WITH THE SCREEN RATHER THAN NARROWING IT. The
    // in-combat armoury mount already passes a synthetic `meta` (equipment.js), so
    // the panel already draws only that many cells — the engine was the half that
    // still accepted any index. The limit is the SAME one already stated there for
    // `equipView` and the fold, not a new one: an earned-but-EMPTY set is not
    // reachable mid-fight. Making it reachable means giving combat the profile,
    // which is a different card and not one to open inside a gate.
    // AND `inCombat` IS NOW REQUIRED THERE TOO (#104, Vira). The `canSwap` above
    // is kept — it supplies the REASON this throws with, before the price is
    // charged — but it is no longer the only thing enforcing the seal: the
    // mutation asks the same function. Two questions, one home, no second copy.
    const activeBefore = combat.loadout.active[slotId];
    const poolBefore = combatEquipmentPoolProjection(combat);
    if (
        !cycleSet(combat.registries, combat.loadout, slotId, setIndex, {
            meta: {},
            inCombat: true,
            classId: p.classId,
            onEquipmentChanged: (event) => combat.emit('equipmentChanged', event),
        })
    )
    {
        throw new Error(`No set ${setIndex} on '${slotId}'`);
    }
    const poolAfter = combatEquipmentPoolProjection(combat);
    ShiftLiveEquipmentPools(p, poolBefore, poolAfter);
    if (cfg.swapCostKind === 'allowance')
    {
        combat.swapsLeft -= 1;
    }
    else
    {
        p.stamina -= price.cost;
    }
    // The hand now holds a different set: its old piece's properties leave with
    // it and the new piece's arrive (source ownership, engine/properties.js).
    syncLoadoutProperties(combat);
    ApplyPoolModifiersToEntity(combat, p, (pred) => evalPredicate(combat, pred, { owner: p }));
    RefreshGearItemProps(combat);
    if (activeBefore !== combat.loadout.active[slotId])
    {
        combat.equipmentChanged = true;
        const currentFor = { maxHp: 'hp', maxMana: 'mana', maxStamina: 'stamina' };
        for (const maxField of EQUIPMENT_POOL_FIELDS)
        {
            const currentField = currentFor[maxField];
            const floor = maxField === 'maxHp' ? 1 : 0;
            const nextMax = Math.max(
                floor,
                p[maxField] + poolAfter[maxField] - poolBefore[maxField],
            );
            combat.equipmentPoolDeficits[currentField] = moveEquipmentPool(
                p,
                maxField,
                LiveEquipmentPoolMaximum(combat, p, maxField, nextMax),
                combat.equipmentPoolDeficits[currentField],
            );
        }
    }

    // Stable generated attack slots rebind wherever combat currently holds them.
    // The intent resolves before this mutation, so no in-flight card changes
    // underneath its own effects.
    const piles = [
        combat.piles.hand,
        combat.piles.draw,
        combat.piles.discard,
        combat.piles.exhaust,
    ];
    const run = {
        deck: [],
        loadout: combat.loadout,
        class: p.classId,
        attributes: combat.combatExpansionVersion === 2
            ? combat.allocatedAttributes
            : combat.attributes,
        ...(combat.combatExpansionVersion === 2
            ? { combatExpansionVersion: 2, ashenBlight: p.ashenBlight }
            : {}),
        itemUpgradeLevels: combat.itemUpgradeLevels,
        equipmentProfileRuleSnapshot: combat.equipmentProfileRuleSnapshot,
        // The birth quota travels with the snapshot. Without it this synthetic run
        // has `deck: []` and stampDeck has nothing to read the quota from, so each
        // pile stamp replans from the CURRENT loadout — and the pile holding the
        // slot the replan dropped throws mid-swap.
        equipmentAttackSlotCount: combat.equipmentAttackSlotCount,
        removedAttackSlotIds: combat.removedAttackSlotIds,
        sideboardedEquipmentCardIds: combat.sideboardedEquipmentCardIds,
        ...(combat.poolDeck ? { poolDeck: true } : {}),
        ...(combat.startingDeckDeployed === true ? { startingDeckDeployed: true } : {}),
        itemMounts: combat.itemMounts,
        // The rows a restamped card's rating reads are the run's own (ruleset 7,
        // model/statRows.js), at the level the fight opened at.
        derivedStatRuleSnapshot: combat.derivedStatRuleSnapshot,
        ...(Number.isInteger(combat.characterLevel)
            ? { level: { level: combat.characterLevel } }
            : {}),
    };
    // Pile stamps are subset calls, so granted/weaponArt instances reconcile
    // here explicitly, BEFORE the stamps: the swapped-out armament's leave every
    // pile, the swapped-in armament's land in the discard pile — and then get
    // carrier/mod-stamped by the pile pass like every other card (dormant while
    // no shipped armament authors either).
    reconcileGrantedCardsInCombat(combat.registries, run, combat.piles);
    for (const pile of piles)
    {
        stampDeck(combat.registries, run, pile);
    }

    // The vessel keeps telling the truth across the ONE mid-fight door equipment
    // moves through: re-derive the stagger threshold from the loadout this swap
    // just changed. Max only — stampPlayerPoiseMax preserves the accumulated
    // value (0 today; nothing writes it), so the future writer's build-up will
    // survive a swap unchanged. This deliberately re-derives over any explicit
    // poiseMax override: after a real swap, the receipt is the truth again.
    stampPlayerPoiseMax(
        p,
        playerPoiseThresholdReceipt(combat.registries, {
            loadout: combat.loadout,
            relics: p.relicIds || [],
            class: p.classId,
            itemUpgradeLevels: combat.itemUpgradeLevels || {},
            attributes: combat.attributes || null,
            derivedStatRuleSnapshot: combat.derivedStatRuleSnapshot || null,
            ...(Number.isInteger(combat.characterLevel)
                ? { level: { level: combat.characterLevel } }
                : {}),
        }).value,
    );

    // The event carries what it COST and under which rule — a price nobody can
    // read back is a price nobody can check, and "try each" is a comparison.
    if (combat.combatExpansionVersion === 2)
    {
        if (!configuredCombat(combat))
        {
            Object.assign(
                p,
                expandedEquipmentProjection(
                    combat.registries,
                    combat.loadout,
                    p.classId,
                    combat.combatExpansionRules.equipment,
                ),
            );
        }
        for (const field of EQUIPMENT_POOL_FIELDS)
        {
            p.baseResourceMaxima[field] += (poolAfter[field] || 0) - (poolBefore[field] || 0);
        }
        if (poolAfter.drawPerTurn !== undefined)
        {
            // Core's equipment attributes already priced the delta above. The legacy
            // Blight adapter would discard those attributes and reset Draw and pools.
            p.energyMax = p.maxStamina;
            p.drawPerTurn = poolAfter.drawPerTurn;
            if (p.liveStats)
            {
                RecomputeLiveStats(combat, p);
            }
        }
        else
        {
            settleExpandedPools(combat, p);
        }
    }
    combat.emit('armamentSwapped', { slotId, setIndex, cost: price.cost, rule: price.ruleId });
    if (cfg.swapEndsTurn)
    {
        doEndTurn(combat);
    }
}

/**
 * Replace, move, or unequip one carried item during the player's turn.
 *
 * This is a combat intent rather than a UI-side loadout edit because equipment
 * changes can rewrite live card piles, resource vessels, Poise, Energy, and the
 * persisted combat snapshot. The existing swap price is reused so switching a
 * prepared set and re-arming one position remain one predictable action economy.
 */
function doChangeEquipment(combat, { slotId, setIndex, pieceId = null })
{
    if (combat.phase !== 'player')
    {
        throw new Error('Equipment can only be changed on your turn');
    }
    const cfg = combat.registries.balance.equipment || {};
    if (!cfg.enabled)
    {
        throw new Error('Equipment is disabled');
    }
    if (!combat.loadout)
    {
        throw new Error('This combat has no loadout');
    }

    const allowed = canEquip(combat.registries, slotId, { inCombat: true });
    if (!allowed.ok)
    {
        throw new Error(allowed.reason);
    }

    const p = combat.player;
    const owned = ownership(combat.registries, { meta: {}, loadout: combat.loadout });
    const equipContext = {
        inCombat: true,
        attributes: combat.combatExpansionVersion === 2
            ? combat.allocatedAttributes
            : combat.attributes,
        ...(combat.combatExpansionVersion === 2
            ? { combatExpansionVersion: 2, ashenBlight: p.ashenBlight }
            : {}),
        itemUpgradeLevels: combat.itemUpgradeLevels,
        armamentLevels: combat.armamentLevels,
        classId: p.classId,
    };

    // Validate and price the requested destination before touching combat state.
    // Category pricing follows the item being equipped, so the preview loadout is
    // the exact input swapCostFor needs for this action.
    const previewLoadout = structuredClone(combat.loadout);
    if (
        !equipPiece(
            combat.registries,
            previewLoadout,
            slotId,
            setIndex,
            pieceId,
            owned,
            equipContext,
        )
    )
    {
        throw new Error('That equipment change is not available');
    }
    const price = swapCostFor(combat.registries, {
        rule: combat.swapCostRule,
        loadout: previewLoadout,
        classId: p.classId,
        slotId,
        setIndex,
        relicDelta: passiveSum(
            combat.registries,
            p.relicIds,
            'swapCostDelta',
            {},
            propertyMountsOf(combat, p),
        ),
    });
    if (cfg.swapCostKind === 'allowance')
    {
        if ((combat.swapsLeft || 0) < 1)
        {
            throw new Error('No equipment changes left this turn');
        }
    }
    else if (p.energy < price.cost)
    {
        throw new Error(`Changing equipment costs ${price.cost} Stamina`);
    }

    const poolBefore = combatEquipmentPoolProjection(combat);
    let changeEvent = null;
    if (
        !equipPiece(combat.registries, combat.loadout, slotId, setIndex, pieceId, owned, {
            ...equipContext,
            onEquipmentChanged: (event) =>
            {
                changeEvent = event;
            },
        })
    )
    {
        throw new Error('That equipment change is no longer available');
    }
    // Unmount the outgoing piece's properties and mount the incoming piece's,
    // now that equipPiece has committed (engine/properties.js).
    syncLoadoutProperties(combat);
    ApplyPoolModifiersToEntity(combat, p, (pred) => evalPredicate(combat, pred, { owner: p }));
    RefreshGearItemProps(combat);
    const poolAfter = combatEquipmentPoolProjection(combat);
    ShiftLiveEquipmentPools(p, poolBefore, poolAfter);
    if (cfg.swapCostKind === 'allowance')
    {
        combat.swapsLeft -= 1;
    }
    else
    {
        p.stamina -= price.cost;
    }
    combat.equipmentChanged = true;
    const currentFor = { maxHp: 'hp', maxMana: 'mana', maxStamina: 'stamina' };
    for (const maxField of EQUIPMENT_POOL_FIELDS)
    {
        const currentField = currentFor[maxField];
        const floor = maxField === 'maxHp' ? 1 : 0;
        const nextMax = Math.max(floor, p[maxField] + poolAfter[maxField] - poolBefore[maxField]);
        combat.equipmentPoolDeficits[currentField] = moveEquipmentPool(
            p,
            maxField,
            LiveEquipmentPoolMaximum(combat, p, maxField, nextMax),
            combat.equipmentPoolDeficits[currentField],
        );
    }

    const run = {
        deck: [],
        loadout: combat.loadout,
        class: p.classId,
        attributes: combat.combatExpansionVersion === 2
            ? combat.allocatedAttributes
            : combat.attributes,
        ...(combat.combatExpansionVersion === 2
            ? { combatExpansionVersion: 2, ashenBlight: p.ashenBlight }
            : {}),
        itemUpgradeLevels: combat.itemUpgradeLevels,
        equipmentProfileRuleSnapshot: combat.equipmentProfileRuleSnapshot,
        equipmentAttackSlotCount: combat.equipmentAttackSlotCount,
        removedAttackSlotIds: combat.removedAttackSlotIds,
        sideboardedEquipmentCardIds: combat.sideboardedEquipmentCardIds,
        ...(combat.poolDeck ? { poolDeck: true } : {}),
        ...(combat.startingDeckDeployed === true ? { startingDeckDeployed: true } : {}),
        itemMounts: combat.itemMounts,
        // The rows a restamped card's rating reads are the run's own (ruleset 7,
        // model/statRows.js), at the level the fight opened at.
        derivedStatRuleSnapshot: combat.derivedStatRuleSnapshot,
        ...(Number.isInteger(combat.characterLevel)
            ? { level: { level: combat.characterLevel } }
            : {}),
    };
    reconcileGrantedCardsInCombat(combat.registries, run, combat.piles);
    for (
        const pile of [
            combat.piles.hand,
            combat.piles.draw,
            combat.piles.discard,
            combat.piles.exhaust,
        ]
    )
    {
        stampDeck(combat.registries, run, pile);
    }
    stampPlayerPoiseMax(
        p,
        playerPoiseThresholdReceipt(combat.registries, {
            loadout: combat.loadout,
            relics: p.relicIds || [],
            class: p.classId,
            itemUpgradeLevels: combat.itemUpgradeLevels || {},
            attributes: combat.attributes || null,
            derivedStatRuleSnapshot: combat.derivedStatRuleSnapshot || null,
            ...(Number.isInteger(combat.characterLevel)
                ? { level: { level: combat.characterLevel } }
                : {}),
        }).value,
    );

    if (combat.combatExpansionVersion === 2)
    {
        if (!configuredCombat(combat))
        {
            Object.assign(
                p,
                expandedEquipmentProjection(
                    combat.registries,
                    combat.loadout,
                    p.classId,
                    combat.combatExpansionRules.equipment,
                ),
            );
        }
        for (const field of EQUIPMENT_POOL_FIELDS)
        {
            p.baseResourceMaxima[field] += (poolAfter[field] || 0) - (poolBefore[field] || 0);
        }
        if (poolAfter.drawPerTurn !== undefined)
        {
            // Core's equipment attributes already priced the delta above. The legacy
            // Blight adapter would discard those attributes and reset Draw and pools.
            p.energyMax = p.maxStamina;
            p.drawPerTurn = poolAfter.drawPerTurn;
            if (p.liveStats)
            {
                RecomputeLiveStats(combat, p);
            }
        }
        else
        {
            settleExpandedPools(combat, p);
        }
    }
    if (changeEvent)
    {
        combat.emit('equipmentChanged', changeEvent);
    }
    combat.emit('equipmentRearmed', {
        slotId,
        setIndex,
        pieceId,
        cost: price.cost,
        rule: price.ruleId,
    });
    if (cfg.swapEndsTurn)
    {
        doEndTurn(combat);
    }
}

/** Read only whether temporary buildup turns this card into an enemy aim.
 * Ordinary source cards need no full numeric preview. Uncertain preparing
 * work keeps the exact detached preview, including its validation/errors.
 */
export function cardNeedsEnemyTargetNow(combat, cardInstanceId)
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
export function cardChoicePlan(combat, cardInstanceId)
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

    if (combat.registries.framework.isUnplayable(def))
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
        && (sourceSnapshots?.size || def.effects.some(effect => effect.op === 'damage')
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
        R.attachAbilityCharges(action, charges, charged, combat);
        expandedActions.push(action);
    }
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
    // An enemy reaction window on this card's own root: it resolves when the root resumes.
    if (Reactions.deferRootPlay(combat))
    {
        return;
    }

    finishAbilityPlay(combat);
}

LinkCardPlay(doPlayCard);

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
export function cardTimelineViewFor(combat, instanceId, targetId = null)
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

function finishAbilityPlay(combat)
{
    const play = R.abilityResolved(combat);
    if (!play)
    {
        return;
    }
    const physicalAttribute = PrimaryChannelAttribute(PHYSICAL_CHANNEL, combat.registries);
    for (const amount of play.gearStrengthGrants || [])
    {
        ChangeAttribute(combat, combat.player, physicalAttribute, amount, { thisTurn: true });
    }
    const inst = play.instance;
    const def = resolveCombatCard(combat, inst);
    FluxAfterPlay(combat, combat.player, play.ref, def); // the cast's element becomes the flux once its own effects have resolved (W25-F)

    // Expanded Powers carry Exhaust; legacy Powers without it leave play.
    // The destination is the framework's call; this engine moves the card.
    if (!combat.result)
    {
        // Wither N (games/ashenspire/content/mechanics/useLimit.json): the copy's Nth play this fight exhausts it. Exhaust keeps precedence.
        const {
            keywords: lifecycleKeywords,
            destinations: lifecycleDestinations,
            cardTypes: lifecycleCardTypes,
        } = effectLifecycleConfig;
        const exhausts = def.keywords?.includes(lifecycleKeywords.exhaust)
            || play.exhaustSelf === true;
        const withered = !exhausts && Withered(combat.player, inst, def, combat);
        const destination = configuredCombat(combat)
            ? (exhausts || withered
                ? lifecycleDestinations.exhaust
                : def.type === lifecycleCardTypes.power
                ? lifecycleDestinations.removed
                : lifecycleDestinations.discard)
            : (play.exhaustSelf === true
                ? lifecycleDestinations.exhaust
                : combat.registries.framework.afterPlayDestination(def, { withered }));
        if (destination === 'EXHAUST_PILE')
        {
            combat.piles.exhaust.push(inst);
            combat.emit('cardExhausted', {
                cardInstanceId: inst.instanceId,
                cardId: inst.cardId,
                reason: withered ? 'withered' : 'played',
            });
        }
        else if (destination === 'HAND')
        {
            combat.piles.hand.push(inst); // Recall After Use (no shipped card carries it yet)
        }
        else if (destination !== 'REMOVED_FROM_PLAY')
        {
            combat.piles.discard.push(inst);
        }
        drainQueue(combat);
    }
}

function doEndTurn(combat, discardIds = [])
{
    if (combat.phase !== 'player')
    {
        throw new Error('Not the player turn');
    }
    validateDiscardChoice(combat, discardIds);
    endPlayerTurn(combat, discardIds);
    if (combat.result)
    {
        return;
    }
    enemyPhase(combat);
    if (Reactions.reactionPaused(combat))
    {
        return;
    }
    if (combat.result)
    {
        return;
    }
    finishReactionPhase(combat);
}

function resumeEnemyTurn(combat)
{
    if (hasCardChoice(combat) || combat.reactionResume)
    {
        return;
    }
    if (!combat.reactionCursor)
    {
        drainQueue(combat);
        finishAbilityPlay(combat);
        return;
    }
    enemyPhase(combat);
    if (combat.result || Reactions.reactionPaused(combat))
    {
        return;
    }
    finishReactionPhase(combat);
}

function finishReactionPhase(combat)
{
    if (combat.reactionHandCleanup)
    {
        finishPlayerHand(combat, combat.reactionHandCleanup.preserveLockedHand);
        delete combat.reactionHandCleanup;
        if (combat.result)
        {
            return;
        }
    }
    rollIntents(combat); // (6) new intents rolled, then back to (2)
    startPlayerTurn(combat);
}

function doUseFlask(combat, { slot, chargeKind, targetId })
{
    if (combat.phase !== 'player')
    {
        throw new Error('Flasks can only be used on the player turn');
    }
    const p = combat.player;
    const chargeId = chargeFlaskId(combat.registries, chargeKind);
    const currentKey = chargeKind && `${chargeKind}Current`;
    if (chargeId && (!p.flaskCharges || p.flaskCharges[currentKey] <= 0))
    {
        throw new Error(`No ${chargeKind} flask charges`);
    }
    const flask = chargeId ? { flaskId: chargeId } : p.flasks[slot];
    if (!flask)
    {
        throw new Error(`No flask in slot ${slot}`);
    }
    const def = combat.registries.flasks.get(flask.flaskId);
    let target = null;
    if (targetId != null)
    {
        target = findEntity(combat, targetId);
        if (!target || !target.alive)
        {
            throw new Error(`Invalid target '${targetId}'`);
        }
    }
    else if (def.targeted)
    {
        target = combat.enemies.find((e) => e.alive) || null;
    }
    if (chargeId)
    {
        p.flaskCharges[currentKey] -= 1;
    }
    else
    {
        p.flasks.splice(slot, 1);
    }
    combat.emit('flaskUsed', { flaskId: flask.flaskId, slot, targetId: target ? target.id : null });
    // Cracked Tear-style passives scale flask amounts (rounded up, SPEC §5.4).
    const amountMult = passiveMult(
        combat.registries,
        p.relicIds,
        'flaskPowerMult',
        propertyMountsOf(combat, p),
    );
    for (const eff of def.effects || [])
    {
        combat.enqueue({
            effect: eff,
            source: p,
            owner: p,
            target,
            meta: amountMult !== 1 ? { amountMult } : {},
        });
    }
    drainQueue(combat);
}

// ---------------------------------------------------------------------------
// Previews — the SAME math the engine executes (SPEC §3.13, §4.2)
// ---------------------------------------------------------------------------

export function getEntity(combat, id)
{
    return findEntity(combat, id);
}