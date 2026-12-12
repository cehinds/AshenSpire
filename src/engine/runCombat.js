import { reconcileGrantedCards } from '../framework/deckComposition.js';
import { gameModule, gameContent } from '../model/gameProfile.js';
import { characterSettings, enemyEffectiveLevel, enemyFightLevel } from '../../engine/kernel/gameConfig.js';
import { gameProfileRatingReceipt, gameProfileEffectiveAttributes } from '../model/gameProfileRun.js';
import { ItemPropertySummary } from '../model/itemProperties.js';
import { GearSummary, GearItemProps } from '../model/gearEffects.js';
import { configuredCombat, configuredModule } from './gameProfileCombat.js';
// engine/runCombat.js — the one door a run's fight is built through.
//
// The live game (src/main.js enterCombat) and every headless simulator
// (tools/runsim.mjs, tools/balance.mjs, tools/measure-classes.mjs) build a
// fight from a run here, so a simulated fight is the fight a player gets: the
// same hand rules, rating rules, swap price, equipment start statuses and
// stamped pools. Before this door each simulator kept its own copy of the
// option list, and the copies had drifted — none passed the hand or rating
// rules, so the bots were measuring a game nobody played.
//
// runCombatEnd(run, combat) is the matching exit: the pools a fight leaves
// behind (HP, Mana, Stamina and their maxima, flasks and their charges, the
// equipment pool deficits) are written back to the run, as the live
// onCombatEnd does, so the next fight opens where this one ended, except that
// Mana is refilled to its maximum as the fight ends (mechanics.mana.combatEndRefill,
// owner 2026-10-31, superseding plan A2's Mana carry).

import { createCombat, previewCard } from './combat.js';
import { createRng } from './rng.js';
import { resolveCombatCard } from './combatExpansion.js';
import { bindCoreSmithingEngine } from '../model/smithingCore.js';
import { runHandRules } from '../model/handRules.js';
import { playInDeckOrder } from '../model/deckRules.js';
import { runMods, resolveSwapCostRule, EQUIPMENT_POOL_FIELDS } from '../model/loadout.js';
import { isPoolDeckMode } from '../model/cardRemoval.js';
import { staminaAtCombatStart, staminaDeficitAtCombatStart, manaAtCombatEnd, manaDeficitAtCombatEnd } from '../framework/resources.js';
import { settleFightConsumables, tickCompanions } from '../model/consumables.js';
import { resolveEnemyLevel } from '../model/levels.js';
import { levelsConfig } from '../content/generated/levelsConfig.js';
import { stampSkillBonuses } from '../model/skills.js';
import { openKnowledgeEncounter } from '../model/enemyKnowledgeRun.js';
import { emptyEnemyKnowledge, mergeEnemyKnowledge } from '../model/enemyKnowledgeProfile.js';
import { limitEnemyIds } from '../model/combatLimits.js';
import { reconcileCombatKnowledge } from './enemyKnowledge.js';
import { RestoreLiveStats } from './liveStats.js';
import { FeedPoolDeltas } from '../model/derivedStatFeeds.js';
import { effectiveAshenBlightAttributes } from '../model/ashenBlight.js';
import { ResolveRuntimeProgressionScale } from '../model/enemyCR.js';

// Owner, 2026-11-20 (characters.enemyLevelScaling, SPEC §17): a Core enemy's level and floor step for this fight from the
// run's act, its floor within the act and the enemy's tier. null when the profile has no table (an older snapshot) or no row.
function enemyFightScaling(run, enemyId) {
  const settings = run.gameProfile?.modules ? characterSettings(run.gameProfile.modules) : null;
  if (!settings?.enemyLevelScaling) return null;
  const row = (gameContent(run, 'enemies') || []).find(entry => entry.id === enemyId);
  if (!row) return null;
  return enemyFightLevel(row, settings, {
    act: Number.isSafeInteger(run.actNumber) && run.actNumber > 0 ? run.actNumber : 1,
    floor: Number.isSafeInteger(run.floor) && run.floor >= 0 ? run.floor : 0,
  });
}
// Each enemy's floor step for this fight (null without enemyLevelScaling): its gear and HP climb by it.
export function EnemyLevelStepsForFight(run, enemyIds) {
  return enemyIds.map(enemyId => enemyFightScaling(run, enemyId)?.step ?? null);
}
export function enemyLevelsForFight(registries, run, enemyIds, encounter = null) {
  return enemyIds.map((enemyId, index) => {
    // enemyLevelScaling, when the profile has it, replaces the by-act levels below for every tier.
    const scaled = enemyFightScaling(run, enemyId);
    if (scaled) return scaled.level;
    // A Core elite or boss fights at its tier's level for this act (enemies.effectiveLevelByAct, owner 2026-11-17).
    const act = Number.isSafeInteger(run.actNumber) && run.actNumber > 0 ? run.actNumber : 1;
    const settings = run.gameProfile?.modules ? characterSettings(run.gameProfile.modules) : null;
    const row = settings?.effectiveLevelByAct ? (gameContent(run, 'enemies') || []).find(entry => entry.id === enemyId) : null;
    const effective = row ? enemyEffectiveLevel(row, settings, act) : null;
    if (effective !== null) return effective;
    const profile = registries.enemies.get(enemyId)?.levelProfile;
    if (!profile) return 1;
    return resolveEnemyLevel(profile, {
      seed: run.seed >>> 0,
      contextKey: `${encounter?.id || enemyIds.join(',')}/${index}`,
      act: Number.isSafeInteger(run.actNumber) && run.actNumber > 0 ? run.actNumber : 1,
      floor: Number.isSafeInteger(run.floor) && run.floor >= 0 ? run.floor : 0,
      targetBand: encounter?.targetBand || profile,
    }).result;
  });
}

/** The run fields a fight consumes, by name — never `...run`. */
export function runCombatPlayer(run) {
  // A fight opens with the Stamina the framework's entry rule gives
  // (mechanics.stamina.combatStartRefill, plan A2); Mana was refilled when the
  // last fight ended (runCombatEnd, mechanics.mana.combatEndRefill).
  // A refill also settles the Stamina deficit an equipment swap carried, so
  // the next swap cannot take the refilled points back.
  const stamina = staminaAtCombatStart({ currentStamina: run.stamina, maxStamina: run.maxStamina });
  const equipmentPoolDeficits = run.equipmentPoolDeficits
    ? { ...run.equipmentPoolDeficits, stamina: staminaDeficitAtCombatStart(run.equipmentPoolDeficits.stamina) }
    : run.equipmentPoolDeficits;
  return {
    classId: run.class,
    ...(run.classUnequipped ? { classUnequipped: true } : {}),
    attributes: !configuredCombat(run) && run.combatExpansionVersion === 2 ? effectiveAshenBlightAttributes(run) : run.attributes,
    allocatedAttributes: run.attributes,
    ashenBlight: run.ashenBlight,
    baseResourceMaxima: run.ashenBlightBasePools,
    // The character level every stat row's `perLevel` reads (ruleset 7).
    level: Number.isInteger(run.level?.level) && run.level.level >= 1 ? run.level.level : 1,
    attributeMode: run.attributeMode, // the scale the dodge reads Dexterity on (plan A3)
    // The rule this run was born with, so the Poise vessel combat stamps
    // is the one its character sheet shows (plan phase 9).
    derivedStatRuleSnapshot: run.derivedStatRuleSnapshot,
    skills: run.skills, // the ledger the progression predicates read (plan phase 4a)
    coreTags: run.coreTags, // the class tree's picks, mounted with the class card (plan phase 5b)
    maxHp: run.maxHp,
    hp: run.hp,
    maxMana: run.maxMana,
    mana: run.mana,
    maxStamina: run.maxStamina,
    stamina,
    energyMax: run.energyMax,
    drawPerTurn: run.drawPerTurn,
    damageBySchoolAdd: run.damageBySchoolAdd,
    equipmentProfileRuleSnapshot: run.equipmentProfileRuleSnapshot,
    equipmentAttackSlotCount: run.equipmentAttackSlotCount,
    removedAttackSlotIds: run.removedAttackSlotIds,
    sideboardedEquipmentCardIds: (run.sideboard || []).map((card) => card.instanceId),
    // A dealt deck's fight keeps the dealt deck's rule at its swap door.
    ...(isPoolDeckMode(run) ? { poolDeck: true } : {}),
    ...(run.startingDeckDeployed === true ? { startingDeckDeployed: true } : {}),
    equipmentPoolDeficits,
    itemUpgradeLevels: run.itemUpgradeLevels,
    itemMounts: run.itemMounts,
    armamentLevels: run.armamentLevels,
    deck: run.deck,
    relicIds: run.relics,
    flasks: run.flasks,
    flaskCharges: run.flaskCharges,
    loadout: run.loadout,
    // SPEC §14.3: the fight's copy of the consumable counts (a revive token
    // spends from it), and the companions whose property mounts at its start.
    consumables: run.consumables && typeof run.consumables === 'object' ? { ...run.consumables } : {},
    companionIds: (Array.isArray(run.companions) ? run.companions : []).map((row) => row.id),
    // SPEC §14.4: the sigils set into slots, mounted while their armament is worn.
    sigilSlots: run.sigilSlots && typeof run.sigilSlots === 'object' ? run.sigilSlots : {},
    // SPEC §15.4: the attuned legendaries, mounted at combat start.
    attunedSigils: Array.isArray(run.attunedSigils) ? run.attunedSigils : [],
  };
}

/**
 * createRunCombat({ registries, rng, run, enemyIds, settings, hpMult, enemyDamageMult,
 *   enemyStatuses, playerStatuses, player }) → combat
 *
 * `settings` is the profile's settings object (meta.settings); a fresh
 * profile's is `{}`, which resolves every per-fight rule to its default.
 * `playerStatuses` are the caller's extra start statuses (Custom Climb); the
 * equipment's own are added here. `player` overrides single player fields
 * (the screenshot door's Poise override).
 */
// An encounter that opts out of scaling fights its enemies as their sheets state them.
const UNSCALED_FIGHT = Object.freeze({
  hpMult: levelsConfig.defaultHpMult,
  damageMult: levelsConfig.defaultDamageMult,
  levelOverride: null,
  enemies: null,
});

export function createRunCombat({
  registries, rng, run, enemyIds: requestedEnemyIds, encounter = null, settings = {},
  hpMult = 1, enemyDamageMult = 1, enemyStatuses = [], playerStatuses = [], player = {},
  beforeFirstIntents = null, afterFirstIntents = null, afterOpeningTurn = null,
  enemyKnowledgeProfile = emptyEnemyKnowledge(),
}) {
  const enemyIds = limitEnemyIds(requestedEnemyIds); // owner, 2026-11-03: at most 3 enemies per fight
  // The every-5th-level skill bonus is derived (SPEC §13.4o): stamped fresh
  // here so the fight's copies carry the levels and hands it starts with.
  if (!configuredCombat(run)) stampSkillBonuses(registries, run);
  const knowledgeRun = run.enemyKnowledgeState ? { ...run, enemyKnowledgeState: structuredClone(run.enemyKnowledgeState) } : null;
  if (knowledgeRun) openKnowledgeEncounter(knowledgeRun, run.mapNodeId || 'combat', encounter?.id || enemyIds.join(','), enemyIds, enemyKnowledgeProfile);
  const configuredRatings = configuredCombat(run) ? gameProfileRatingReceipt(registries, run) : null;
  const enemiesMap = new Map((registries?.enemies?.all?.() || []).map(def => [def.id, def]));
  const syntheticEncounter = encounter || { id: enemyIds.join(','), enemies: enemyIds, pool: 'normal' };
  const scaled = syntheticEncounter[levelsConfig.scalingKey] !== false;
  const progScale = !scaled
    ? UNSCALED_FIGHT
    : ResolveRuntimeProgressionScale(
      registries?.balance?.levels,
      syntheticEncounter,
      enemiesMap,
      {
        act: Number.isSafeInteger(run.actNumber) && run.actNumber > 0 ? run.actNumber : 1,
        floor: Number.isSafeInteger(run.floor) && run.floor > 0 ? run.floor : 1,
        pool: syntheticEncounter.pool || 'normal',
      },
    );
  const effectiveEnemyIds = Array.isArray(progScale.enemies)
    && progScale.enemies.length > levelsConfig.zero
    ? progScale.enemies
    : enemyIds;
  const baseLevels = enemyLevelsForFight(
    registries,
    run,
    effectiveEnemyIds,
    encounter,
  );
  const resolvedLevels = baseLevels.map(
    levelValue => (
      progScale.levelOverride !== null
        ? progScale.levelOverride
        : levelValue
    ),
  );
  // A fight that opts out of scaling ignores the seat tier multipliers its caller passes too.
  const callerHpMult = scaled ? hpMult : levelsConfig.defaultHpMult;
  const callerDamageMult = scaled ? enemyDamageMult : levelsConfig.defaultDamageMult;
  const effectiveHpMult = callerHpMult * progScale.hpMult;
  const effectiveDamageMult = callerDamageMult * progScale.damageMult;
  const combat = createCombat({
    ...(knowledgeRun ? { knowledge: { rules: run.enemyKnowledgeRules, encounter: knowledgeRun.enemyKnowledgeState.currentEncounter,
      bankable: knowledgeRun.enemyKnowledgeState.bankable, profiles: { player: mergeEnemyKnowledge(knowledgeRun.enemyKnowledgeState.pending, enemyKnowledgeProfile) } } } : {}),
    gameProfile: run.gameProfile || null,
    rangePolicy: run.rangePolicy || null,
    combatExpansionVersion: run.combatExpansionVersion || 1,
    reactionRulesVersion: run.reactionRulesVersion || null,
    reactionRules: run.reactionRules,
    combatExpansionRules: run.combatExpansionRules,
    combatKey: [
      run.seed,
      run.actNumber,
      run.floor,
      run.mapNodeId || effectiveEnemyIds.join(','),
    ].join('/'),
    // ONE ROW FORMAT, READ FROM THE RUN (ruleset 7). The rating rows and the
    // three hand rows are this run's own — its snapshot's (its class's opening
    // hand among them), or for a run born before ruleset 7 the retired homes it
    // was priced by (model/statRows.js). Snapshotted into the fight, so a saved
    // fight keeps the hand it was born with.
    breakMeterVersion: run.advancedConfigSnapshot?.breakMeterVersion,
    handRules: runHandRules(registries, run, settings),
    // Play in deck order (SPEC §14.1): read here, once, like the other rules.
    orderedDraw: playInDeckOrder(settings),
    registries,
    rng,
    player: { ...runCombatPlayer(run),
      ...(configuredRatings ? { ratings: configuredRatings.totals, ratingSources: configuredRatings.sources,
        attributes: gameProfileEffectiveAttributes(registries, run),
        itemProps: { ...ItemPropertySummary(run), ...GearItemProps(GearSummary(registries, run.loadout, run.class, run)) }, // W25 step 6 and the 2026-11-18 gear vocabulary: what the gear and relics set for this fight
        baseEvasionBonus: configuredRatings.baseEvasionBonus, basePrecisionBonus: configuredRatings.basePrecisionBonus } : {}),
      ...player },
    enemyIds: effectiveEnemyIds,
    enemyRows: encounter?.rows || [],
    enemyLevels: scaled ? resolvedLevels : [],
    enemyLevelSteps: scaled ? EnemyLevelStepsForFight(run, effectiveEnemyIds) : [],
    hpMult: effectiveHpMult,
    enemyScaling: scaled,
    enemyDamageMult: effectiveDamageMult,
    enemyStatuses,
    beforeFirstIntents,
    afterFirstIntents,
    afterOpeningTurn,
    // WHICH SWAP PRICE THIS FIGHT IS UNDER (A8). Read once, here, at the same
    // point the other per-fight rules are decided — Settings → Advanced changes
    // it for the NEXT fight, which is what the row's note promises, and is why
    // there is no live re-read inside the swap.
    swapCostRule: resolveSwapCostRule(registries, { settings: settings || {} }),
    // `self.*` mods (Strength from an oathsworn set, Regen from a warm habit)
    // enter through the same door Custom Climb buffs already used — the engine
    // has no equipment code, only statuses applied at combat start.
    playerStatuses: [...playerStatuses, ...runMods(registries, run.loadout, run.class).startStatuses],
  });
  if (combat.rangeState && !run.rangePolicy) run.rangePolicy = structuredClone(combat.rangeState.policy);
  if (knowledgeRun) run.enemyKnowledgeState = knowledgeRun.enemyKnowledgeState;
  return combat;
}

/** Write what a fight leaves behind back onto the run (live onCombatEnd's first half). */
export function runCombatEnd(run, combat) {
  RestoreLiveStats(combat); // a fight that ended another way still hands the run its fight-start maxima (idempotent)
  if(combat.proposalRewards && !combat.proposalRewards.settled) {run.cinders=(run.cinders || 0)+Math.max(0,combat.proposalRewards.cinders || 0);combat.proposalRewards.settled=true;}
  reconcileCombatKnowledge(run, combat);
  // A custom stat's pool feed lasts one fight: the run keeps the maxima without it.
  const fed = FeedPoolDeltas(combat, combat.player);
  // Headless callers can finish without taking a combat checkpoint. Persist
  // Core's current equipment grants here too, without copying live piles.
  if (run.gameProfile?.foundation?.mode === 'configured' && gameModule(run, 'cards')?.mode === 'configured') {
    run.loadout = structuredClone(combat.loadout);
    run.drawPerTurn = combat.player.drawPerTurn - fed.draw;
    run.energyMax = combat.player.energyMax - fed.stamina;
    reconcileGrantedCards(combat.registries, run);
  }
  if (combat.combatExpansionVersion === 2) {
    run.ashenBlight = structuredClone(combat.player.ashenBlight);
    run.ashenBlightBasePools = structuredClone(combat.player.baseResourceMaxima);
  }
  run.flasks = combat.player.flasks; // drunk flasks stay drunk
  run.flaskCharges = combat.player.flaskCharges ? { ...combat.player.flaskCharges } : run.flaskCharges;
  for (const field of ['hp', 'mana', 'stamina']) {
    const maxField = `max${field[0].toUpperCase()}${field.slice(1)}`;
    const unfedMax = combat.player[maxField] - fed[field];
    const held = (amount) => (fed[field] ? Math.min(amount, unfedMax) : amount);
    run[field] = field === 'stamina' ? Math.min(combat.player.stamina, unfedMax) : held(combat.player[field]);
    if (field === 'mana') run.mana = manaAtCombatEnd({ currentMana: held(combat.player.mana), maxMana: unfedMax });
    run[maxField] = unfedMax;
  }
  if (combat.equipmentChanged && run.loadout) {
    const mods = runMods(combat.registries, run.loadout, run.class, run);
    run.equipmentPoolBonuses = Object.fromEntries(EQUIPMENT_POOL_FIELDS.map(field => [field, mods[field]]));
  }
  run.equipmentPoolDeficits = { ...combat.equipmentPoolDeficits };
  run.equipmentPoolDeficits.mana = manaDeficitAtCombatEnd(run.equipmentPoolDeficits.mana ?? 0);
  // SPEC §14.3: a spent revive token stays spent, and every companion is one
  // fight closer to leaving, win or loss.
  settleFightConsumables(run, combat);
  tickCompanions(run);
}

// Core Smith card rows run real fights through this engine (model/smithingCore.js binds rather than imports it).
bindCoreSmithingEngine({ createRunCombat, previewCard, createRng, resolveCombatCard });
