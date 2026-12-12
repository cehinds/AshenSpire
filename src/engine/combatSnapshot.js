import { persistedEventLog } from '../model/runStorage.js';
import { pinGameProfileCopy } from '../model/ownedGameProfile.js';
import { validateFixCoreRules, normalizeFixCoreRules } from '../model/fixCoreMechanics.js';
import { clampStackCounts } from '../model/combatTacticsRules.js';
import { formationOccupancyProblems } from '../model/formationOccupancy.js';
import { enemyBurdenProblems } from './enemyBurdens.js';
import { hasCardChoice } from './cardZones.js';
import { PlayLogSnapshotField, RestorePlayLogs } from './playChain.js';
import { validateGameProfileSnapshot, gameModule } from '../model/gameProfile.js';
import { markVerifiedProfile } from '../model/verifiedProfiles.js';
import { freezeProfile, configuredCombat } from './gameProfileCombat.js';
// src/engine/combatSnapshot.js — CombatSnapshotService.
//
// A save is a committed combat state, not a replay instruction. Registries,
// RNG, queues, buffers, and runtime methods stay outside persisted data; this
// service validates the versioned model and reconnects those dependencies.

import { bindTurnStamina } from '../model/turnStamina.js';
import { emitEvent, evalPredicate } from './triggers.js';
import { AttachModifierAmountReader } from './modifierAmountReader.js';
import { ApplyPoolModifiersToEntity } from '../model/entityModifiers.js';
import { syncConfiguredEnemyProperties, syncLoadoutProperties, syncRelicProperties, syncClassProperties, syncCompanionProperties, syncSigilProperties } from './properties.js';
import { stampPlayerPoiseMax } from '../model/state.js';
import { playerPoiseThresholdReceipt } from '../model/statProjection.js';
import { attachSkillXp } from './skillXp.js';
import { configuredSkillProgression } from '../model/gameProfileProgression.js';
import { controlRestrictions, backfillPersistentPoise } from './combatStatusControl.js';
import { ashenBlightRestorationPercent } from './ashenBlight.js';
import { COMBAT_SNAPSHOT_VERSION, assertCombatSnapshot, bringStancesForward } from '../model/combatSnapshot.js';
import { runMods, EQUIPMENT_POOL_FIELDS } from '../model/loadout.js';
import { reconcileGrantedCards } from '../framework/deckComposition.js';
import { refillWeaknesses } from './weaknesses.js';
import { bringRangesForward } from '../model/combatRanges.js';

/**
 * A fight saved before plan phase 2 keyed its relic gates `relic:<owner>:<id>:<i>`;
 * the mount scan that replaced it keys them `property:<owner>:relic:<id>:<i>`.
 * The rename is carried here rather than left to sort itself out, because what
 * those keys hold is `once` and `limitPerTurn` — a Forsaken Medallion that had
 * already spent its one opening strike would spend it again on the turn the
 * player reloaded, which is the save reading as a small refund.
 *
 * ONE-WAY AND LOSSLESS: each old key names exactly one new key, the new form is
 * never rewritten, and a snapshot with neither form is untouched. It stays until
 * no save in the wild predates the move; it costs one pass over a map that holds
 * a few dozen entries.
 */
const RELIC_GATE_KEY = /^relic:(.+):([^:]+):(\d+)$/;
function carryRelicGateKeys(entries) {
  if (!Array.isArray(entries)) return entries;
  return entries.map((entry) => {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string') return entry;
    const m = RELIC_GATE_KEY.exec(entry[0]);
    return m ? [`property:${m[1]}:relic:${m[2]}:${m[3]}`, entry[1]] : entry;
  });
}

const snapshotProfilesValidated = new WeakSet();

/**
 * THE EVENT LOG IS PERSISTED WITHOUT THE EVALUATION CONTEXT EACH EVENT CARRIED.
 *
 * `emitEvent` stamps every event raised inside a card play with `abilityBefore`
 * (the per-turn counters) and `abilityEntities` (a structuredClone of the
 * player and every enemy) so triggers scanned DURING that event can read the
 * pre-play state. That context is read only while the event is being scanned
 * (triggers.js, abilityRiders.js) and never again from the log, but at 5-9 KB
 * an event it made a long boss fight's save grow ~100 KB a turn (3.6 MB at turn
 * 40) and the browser's 5 MB quota refuse the autosave. A committed snapshot has
 * no event mid-scan (an in-flight choice resumes from the ability queue, not
 * the log), so the two fields are dropped from the rows written. The live
 * `combat.eventLog` is not touched; every other field of every row, and so the
 * combat log a resumed fight shows, is unchanged.
 */
/** Return the JSON-safe state of one fully committed combat turn. */
export function serializeCombatSnapshot(combat) {
  if (!combat || typeof combat !== 'object') throw new Error('Cannot save a missing combat');
  if (combat._buffer !== null || (combat.queue && combat.queue.length && !hasCardChoice(combat) && !combat.pendingReaction)) {
    throw new Error('Combat is still resolving; wait for the action to finish before saving');
  }
  const formationErrors = formationOccupancyProblems(combat);
  if (formationErrors.length) throw new Error(formationErrors.join('; '));
  const snapshot = structuredClone({
    version: COMBAT_SNAPSHOT_VERSION,
    ...(combat.core2ActionRulesVersion !== undefined ? { core2ActionRulesVersion: combat.core2ActionRulesVersion } : {}),
    ...(combat.fixCoreRules ? {fixCoreRules:validateFixCoreRules(combat.fixCoreRules)} : {}),
    ...(combat.rangeState !== undefined ? { rangeState: combat.rangeState } : {}),
    ...(combat.formationPolicy ? { formationPolicy: combat.formationPolicy } : {}),
    ...(combat.gameProfile ? { gameProfile: combat.gameProfile, gameProfileCommands: combat.gameProfileCommands || 0, gameProfileInterrupts: combat.gameProfileInterrupts || {} } : {}),
    ...(combat.combatExpansionVersion === 2 ? { combatExpansionVersion: 2, combatExpansionRules: combat.combatExpansionRules, combatKey: combat.combatKey,
      expansionActionSerial: combat.expansionActionSerial || 0, pendingExpansionActions: combat.pendingExpansionActions || 0, allocatedAttributes: combat.allocatedAttributes } : {}),
    ...(combat.combatMatchupRules ? { combatMatchupRules: combat.combatMatchupRules } : {}),
    ...(combat.combatIntentRules ? { combatIntentRules: combat.combatIntentRules } : {}),
    ...(combat.enemyKnowledge ? { enemyKnowledge: combat.enemyKnowledge } : {}),
    ...([1, 2].includes(combat.reactionRulesVersion) ? { reactionRulesVersion: combat.reactionRulesVersion,
      ...(combat.reactionCursor ? { reactionCursor: combat.reactionCursor } : {}),
      ...(combat.reactionHandCleanup ? { reactionHandCleanup: combat.reactionHandCleanup } : {}),
      ...(combat.pendingReaction ? { pendingReaction: combat.pendingReaction } : {}),
      ...(combat.reactionRulesVersion === 2 ? { reactionRules: combat.reactionRules } : {}),
      ...(combat.reactionStack ? { reactionStack: combat.reactionStack } : {}),
      ...(combat.enemyReactionRolls ? { enemyReactionRolls: combat.enemyReactionRolls } : {}),
      ...(combat.reactionRootPlay ? { reactionRootPlay: combat.reactionRootPlay } : {}),
      ...(combat.reactionResume ? { reactionResume: { ...combat.reactionResume, queue: combat.reactionResume.queue.map(({ source, owner, target, ...action }) => ({ ...action, sourceId: source?.id, ownerId: owner?.id, targetId: target?.id })) } } : {}) } : {}),
    ...([1, 2].includes(combat.breakMeterVersion) ? { breakMeterVersion: combat.breakMeterVersion } : {}),
    ...(combat.handRules ? { handRules: combat.handRules, pendingDiscardDraw: combat.pendingDiscardDraw || 0 } : {}),
    ...(combat.mulliganUsed ? { mulliganUsed: true } : {}),
    ...(combat.orderedDraw ? { orderedDraw: combat.orderedDraw } : {}),
    equipmentProfileRuleSnapshot: combat.equipmentProfileRuleSnapshot,
    equipmentAttackSlotCount: combat.equipmentAttackSlotCount,
    removedAttackSlotIds: combat.removedAttackSlotIds,
    ...(combat.sideboardedEquipmentCardIds?.length ? { sideboardedEquipmentCardIds: combat.sideboardedEquipmentCardIds } : {}),
    ...(combat.poolDeck ? { poolDeck: true } : {}),
    itemUpgradeLevels: combat.itemUpgradeLevels,
    itemMounts: combat.itemMounts,
    equipmentPoolDeficits: combat.equipmentPoolDeficits,
    equipmentChanged: !!combat.equipmentChanged,
    turn: combat.turn,
    phase: combat.phase,
    result: combat.result,
    handMax: combat.handMax,
    drawPerTurn: combat.drawPerTurn,
    ...(Number.isInteger(combat.characterLevel) ? { characterLevel: combat.characterLevel } : {}),
    player: combat.player,
    enemies: combat.enemies,
    loadout: combat.loadout,
    attributes: combat.attributes,
    attributeMode: combat.attributeMode || null,
    // THE RULE THE FIGHT WAS PRICED UNDER, AND IT HAS TO RIDE. The Poise
    // vessel is RE-DERIVED on restore (see below), and it is derived from this
    // snapshot — leaving it out meant a resumed fight re-priced the meter on
    // the AUTHORED table. That was invisible while every creation mode
    // converted one-for-one; the lean mode converts at a fifth, so the same
    // Constitution was suddenly worth a fifth of the vessel the moment a
    // player saved and came back.
    derivedStatRuleSnapshot: combat.derivedStatRuleSnapshot || null,
    swapCostRule: combat.swapCostRule,
    swapsLeft: combat.swapsLeft,
    ...(combat.proposalRewards ? {proposalRewards:combat.proposalRewards} : {}),
    piles: combat.piles,
    ...PlayLogSnapshotField(combat),
    ...(combat.hiddenCards ? {hiddenCards:combat.hiddenCards} : {}),
    ...(hasCardChoice(combat) || combat.pendingReaction ? {
      ...(hasCardChoice(combat) ? { ...(combat.pendingAbilityDiscard ? {pendingAbilityDiscard:combat.pendingAbilityDiscard} : {pendingCardChoice:combat.pendingCardChoice}), pendingAbilityPlay: combat.pendingAbilityPlay } : {}),
      abilityQueue: combat.queue.map(({ source, owner, target, ...action }) => ({ ...action, sourceId: source?.id, ownerId: owner?.id, targetId: target?.id })),
    } : {}),
    eventLog: persistedEventLog(combat.eventLog),
    triggerState: [...combat.triggerState.entries()],
    idCounter: combat._idCounter,
    emitDepth: combat._emitDepth,
    // The skill ledger the fight was handed and the XP receipt it has paid so
    // far (plan phase 4a): a fight resumed mid-way keeps what it earned.
    skills: combat.skills,
    skillXp: combat.skillXp,
    coreTags: combat.coreTags,
    // SPEC §14.3: the fight's consumable counts (a spent revive token stays
    // spent on a reload; the log alone could not keep it so) and the
    // companions it mounted, which a restore mounts again.
    ...(combat.consumables && typeof combat.consumables === 'object' ? { consumables: combat.consumables } : {}),
    companions: combat.companions || [],
    // SPEC §14.4: the sigil slots the fight mounts from, so a restore mounts
    // the same sigils while their armaments are worn.
    sigilSlots: combat.sigilSlots && typeof combat.sigilSlots === 'object' ? combat.sigilSlots : {},
    // SPEC §15.4: the attuned legendaries, which a restore mounts again.
    attunedSigils: Array.isArray(combat.attunedSigils) ? combat.attunedSigils : [],
  });
  // The snapshot carries a structuredClone of the fight's game profile, which
  // is an immutable per-run snapshot. Re-hashing an identical copy on every save
  // cost ~100 ms at 4x CPU, so once a profile object has passed validation in a
  // snapshot, later clones of that same object inherit it (the runtime-hash
  // check in validateVerifiedProfile still applies). First save validates for real.
  const source = combat.gameProfile;
  const trusted = !!snapshot.gameProfile && snapshotProfilesValidated.has(source);
  if (trusted) markVerifiedProfile(snapshot.gameProfile);
  assertCombatSnapshot(snapshot);
  if (snapshot.gameProfile && source && typeof source === 'object') snapshotProfilesValidated.add(source);
  return snapshot;
}

/** Restore a snapshot without replaying combat start, draws, or enemy rolls. */
/**
 * `fallbackAttackSlotCount` is the RUN's birth quota, for a snapshot written
 * before that field existed. The run is the authority — save.js recovers it at
 * the load door from the run's own deck — and the snapshot carrying a copy is
 * an optimisation, so the read falls back rather than the migration writing
 * into stored data. Healing the snapshot instead would make migration
 * non-idempotent for a current one, which tools/weapon-card-packages.mjs is
 * right to assert against: a load must not rewrite a snapshot it understands.
 */
// `fallback` is run context: a boolean only when the caller holds the run
// (main.js resumeRun passes isPoolDeckMode(run)). Left undefined, the
// snapshot's own flag stands, so a standalone round trip of a Sealed or
// Draft fight restores it; only a supplied context can disagree.
function restoredPoolDeck(saved, fallback) {
  if (saved !== undefined && saved !== true) throw new Error(`combat snapshot poolDeck must be true when present (got ${JSON.stringify(saved)})`);
  if (typeof fallback === 'boolean' && saved === true && fallback === false) throw new Error('combat snapshot poolDeck disagrees with the run\'s deck mode');
  return saved === true || fallback === true;
}

/**
 * A fight saved by build 0.7.4.216 can hold persistentPoise.barrierBonus (Ward/Barrier Poise) above its maximum: a stat change rebuilt the
 * maximum without the bonus. Such a save was refused on every dispatch. Load gives the bonus back to the maximum (a fractional one is floored),
 * so the run goes on; a healthy snapshot is untouched.
 */
function repairPoiseBonus(entity) {
  const poise = entity?.persistentPoise;
  if (!poise || typeof poise !== 'object' || poise.barrierBonus === undefined || !Number.isFinite(poise.barrierBonus)) return;
  const bonus = Math.max(0, Math.floor(poise.barrierBonus));
  if (bonus !== poise.barrierBonus) { if (bonus > 0) poise.barrierBonus = bonus; else delete poise.barrierBonus; }
  if (bonus > poise.max && Number.isSafeInteger(poise.max)) poise.max += bonus;
}

export function restoreCombatSnapshot({
  registries,
  rng,
  snapshot,
  fallbackAttackSlotCount,
  fallbackRemovedAttackSlotIds,
  fallbackDerivedStatRuleSnapshot,
  fallbackAttributeMode,
  fallbackPoolDeck,
  fallbackStartingDeckDeployed,
  expectedGameProfile = null,
  trustedProfile = false,
}) {
  // A fight saved before the range rename reads melee/reach/ranged (combatRanges.js);
  // the caller's object is left as saved.
  const saved = structuredClone(snapshot);
  bringRangesForward(saved);
  bringStancesForward(saved);
  // Stack counts above the live cap (a cap changed since the save) load clamped, never refused.
  const enemies = Array.isArray(saved?.enemies) ? saved.enemies : [];
  for (const entity of [saved?.player, ...enemies]) { clampStackCounts(entity, saved?.fixCoreRules?.statusCaps === 'none'); repairPoiseBonus(entity); }
  if (saved?.fixCoreRules) saved.fixCoreRules = normalizeFixCoreRules(saved.fixCoreRules);
  assertCombatSnapshot(saved);
  // A debug restore of a snapshot this page just wrote (trustedProfile) skips re-checking the
  // profile it carries.
  if (saved.gameProfile && !trustedProfile) validateGameProfileSnapshot(saved.gameProfile);
  if (expectedGameProfile && saved.gameProfile?.hash !== expectedGameProfile.hash) throw new Error('Combat game profile does not match the run configuration');
  if (saved.pendingCardChoice?.effect?.transformTo) registries.cards.get(saved.pendingCardChoice.effect.transformTo);
  for(const enemy of saved.enemies) {const errors=enemyBurdenProblems(enemy,registries);if(errors.length)throw new Error(`Malformed enemy burden: ${errors.join('; ')}`);}
  const combat = {
    ...(saved.core2ActionRulesVersion !== undefined ? { core2ActionRulesVersion: saved.core2ActionRulesVersion } : {}),
    ...(saved.fixCoreRules ? {fixCoreRules:validateFixCoreRules(saved.fixCoreRules)} : {}),    ...(saved.gameProfile ? { gameProfile: pinGameProfileCopy(saved.gameProfile, freezeProfile), gameProfileCommands: saved.gameProfileCommands || 0, gameProfileInterrupts: saved.gameProfileInterrupts || {} } : {}),
    registries,
    rng,
    ...(saved.rangeState !== undefined ? { rangeState: saved.rangeState } : {}),
    ...(saved.formationPolicy ? { formationPolicy: saved.formationPolicy } : {}),
    ...(saved.combatExpansionVersion === 2 ? { combatExpansionVersion: 2, combatExpansionRules: saved.combatExpansionRules, combatKey: saved.combatKey,
      expansionActionSerial: saved.expansionActionSerial || 0, pendingExpansionActions: saved.pendingExpansionActions || 0, allocatedAttributes: saved.allocatedAttributes } : {}),
    ...(saved.combatMatchupRules ? { combatMatchupRules: saved.combatMatchupRules } : {}),
    ...(saved.combatIntentRules ? { combatIntentRules: saved.combatIntentRules } : {}),
    ...(saved.enemyKnowledge ? { enemyKnowledge: saved.enemyKnowledge } : {}),
    ...([1, 2].includes(saved.breakMeterVersion) ? { breakMeterVersion: saved.breakMeterVersion } : {}),
    // `ratingAttributeScale` IS NOT CARRIED BACK (owner, 2026-09-21). A fight
    // saved by an earlier build holds the creation-scale divisor its ratings
    // and hand sizes were read through; nothing divides an attribute any more,
    // so restoring it would put a number into the live combat that no formula
    // reads and the next save would write out again. The resumed fight is
    // rated by the one calculation, like every other. `combatSnapshotProblems`
    // still tolerates the field on disk, so an older save still loads.
    ...(saved.handRules ? { handRules: saved.handRules, pendingDiscardDraw: saved.pendingDiscardDraw || 0 } : {}),
    ...(saved.mulliganUsed ? { mulliganUsed: true } : {}),
    // Absent on a snapshot written before Play in deck order: that fight shuffles.
    orderedDraw: saved.orderedDraw || null,
    equipmentProfileRuleSnapshot: saved.equipmentProfileRuleSnapshot,
    removedAttackSlotIds: saved.removedAttackSlotIds ?? structuredClone(fallbackRemovedAttackSlotIds || []),
    sideboardedEquipmentCardIds: saved.sideboardedEquipmentCardIds || [],
    // The run's own rule backs the snapshot's flag (model/cardRemoval.js), and
    // when the caller knows the run the two must agree, never be OR-ed.
    ...(restoredPoolDeck(saved.poolDeck, fallbackPoolDeck) ? { poolDeck: true } : {}),
    // The run owns this flag; a snapshot never stores it, so an older save reads as stock.
    ...(fallbackStartingDeckDeployed === true ? { startingDeckDeployed: true } : {}),
    equipmentAttackSlotCount: Number.isFinite(saved.equipmentAttackSlotCount)
      ? saved.equipmentAttackSlotCount
      : (Number.isFinite(fallbackAttackSlotCount) ? fallbackAttackSlotCount : undefined),
    itemUpgradeLevels: saved.itemUpgradeLevels || Object.fromEntries(
      Object.entries(saved.armamentLevels || {}).map(([id, level]) => [`armament/${id}`, level]),
    ),
    // Absent on a snapshot written before mounts existed, and left absent:
    // every reader treats a missing map as "nothing done", and writing `{}`
    // here would rewrite a snapshot the load already understood.
    itemMounts: saved.itemMounts,
    equipmentPoolDeficits: saved.equipmentPoolDeficits,
    equipmentChanged: saved.equipmentChanged,
    turn: saved.turn,
    phase: saved.phase,
    result: saved.result,
    handMax: saved.handMax,
    drawPerTurn: saved.drawPerTurn,
    // Absent on a fight saved before ruleset 7, whose rows read no level.
    ...(Number.isInteger(saved.characterLevel) ? { characterLevel: saved.characterLevel } : {}),
    player: bindTurnStamina({ ...saved.player, stamina: saved.player.energy, maxStamina: saved.player.energyMax ?? saved.player.maxStamina }),
    // A fight saved before enemy weaknesses: its enemies take their definition's (SPEC 5.3).
    enemies: saved.enemies,
    loadout: saved.loadout,
    attributes: saved.attributes,
    // A snapshot from before the field reads the run's creation mode.
    attributeMode: saved.attributeMode || fallbackAttributeMode || null,
    // A snapshot written before this field existed has none of its own, so it
    // reads the RUN's — the same shape fallbackAttackSlotCount above uses, the
    // run being the authority and the snapshot's copy the optimisation. Null
    // only for a caller that has neither.
    derivedStatRuleSnapshot: saved.derivedStatRuleSnapshot || fallbackDerivedStatRuleSnapshot || null,
    swapCostRule: saved.swapCostRule,
    swapsLeft: saved.swapsLeft,
    ...(saved.proposalRewards ? {proposalRewards:saved.proposalRewards} : {}),
    piles: saved.piles,
    ...(saved.hiddenCards ? {hiddenCards:saved.hiddenCards} : {}),
    queue: [],
    ...((saved.pendingAbilityDiscard || saved.pendingCardChoice) ? { ...(saved.pendingAbilityDiscard ? {pendingAbilityDiscard:saved.pendingAbilityDiscard} : {pendingCardChoice:saved.pendingCardChoice}), pendingAbilityPlay:saved.pendingAbilityPlay } : {}),
    eventLog: saved.eventLog,
    _buffer: null,
    triggerState: new Map(carryRelicGateKeys(saved.triggerState)),
    _idCounter: saved.idCounter,
    _emitDepth: saved.emitDepth,
    // A snapshot written before the ledger existed resumes with an empty one:
    // the gates read level 0 and the receipt starts here, as createCombat's do.
    skills: saved.skills ?? {},
    skillXp: saved.skillXp ?? {},
    coreTags: Array.isArray(saved.coreTags) ? saved.coreTags : [],
    // A snapshot from before SPEC §14.3 carries neither: no counts (null, so
    // its combat end leaves the run's alone) and no companion mounted.
    consumables: saved.consumables && typeof saved.consumables === 'object' ? saved.consumables : null,
    companions: Array.isArray(saved.companions) ? saved.companions : [],
    // A snapshot from before SPEC §14.4 carries no slots and mounts no sigil.
    sigilSlots: saved.sigilSlots && typeof saved.sigilSlots === 'object' && !Array.isArray(saved.sigilSlots) ? saved.sigilSlots : {},
    // A snapshot from before SPEC §15.4 carries no attuned sigil and mounts none.
    attunedSigils: Array.isArray(saved.attunedSigils) ? saved.attunedSigils : [],
  };
  combat.emit = (type, payload) => emitEvent(combat, type, payload);
  combat._emitEvent = emitEvent;
  // The one listener createCombat hooks on the bus, hooked again here: the
  // raw emitter alone would record no XP for the rest of the restored fight.
  if (!configuredCombat(combat) || configuredSkillProgression(combat)) attachSkillXp(combat);
  combat.enqueue = (action) => combat.queue.push(action);
  combat.evalPredicate = (pred, pctx) => evalPredicate(combat, pred, pctx);
  AttachModifierAmountReader(combat);
  for (const key of ['reactionRulesVersion', 'reactionRules', 'reactionStack', 'reactionCursor', 'reactionHandCleanup', 'pendingReaction', 'reactionResume', 'enemyReactionRolls', 'reactionRootPlay']) {
    if (saved[key] !== undefined) combat[key] = saved[key];
  }
  RestorePlayLogs(combat, saved);
  if (saved.abilityQueue) {
    const groups = new Map();
    for (const action of [...saved.abilityQueue, ...(saved.reactionResume?.queue || [])]) {
      const group = action.meta?.expansionGroup;
      if (!group) continue;
      if (!groups.has(group.key)) groups.set(group.key, group);
      action.meta.expansionGroup = groups.get(group.key);
    }
    const entity = id => id === combat.player.id ? combat.player : combat.enemies.find(e => e.id === id);
    combat.queue = saved.abilityQueue.map(({ sourceId, ownerId, targetId, ...action }) => ({ ...action, source: entity(sourceId), owner: entity(ownerId), target: entity(targetId) || null }));
    if (combat.reactionResume) combat.reactionResume.queue = combat.reactionResume.queue.map(({ sourceId, ownerId, targetId, ...action }) => ({ ...action, source: entity(sourceId), owner: entity(ownerId), target: entity(targetId) || null }));
  }
  combat.nextInstanceId = () => `gen${++combat._idCounter}`;
  if (combat.combatExpansionVersion === 2) {
    combat.combatControlRestrictions = entity => controlRestrictions(combat, entity);
    combat.restorationModifierPercent = (entity, kind) => ashenBlightRestorationPercent(combat, entity, kind, String(entity.combatOwnerCycle || 0));
  }
  // Property mounts are never saved (definitions are not persisted): they are
  // re-derived from the restored loadout and relics, exactly as createCombat
  // derives them.
  syncLoadoutProperties(combat);
  syncRelicProperties(combat);
  syncClassProperties(combat);
  syncCompanionProperties(combat);
  syncSigilProperties(combat);
  syncConfiguredEnemyProperties(combat);
  ApplyPoolModifiersToEntity(combat, combat.player, (pred) => evalPredicate(combat, pred, { owner: combat.player }));
  for (const enemy of combat.enemies)
  {
    ApplyPoolModifiersToEntity(combat, enemy, (pred) => evalPredicate(combat, pred, { owner: enemy }));
  }
  // The player's poise max is RE-DERIVED, never trusted from the save (plan
  // phase 8): a fight saved before the formula changed keeps its accumulated
  // value and takes the receipt's max — Constitution, body armour, relics —
  // exactly as a fresh fight would (stampPlayerPoiseMax clamps the value).
  if (!configuredCombat(combat) && combat.player && combat.loadout) {
    stampPlayerPoiseMax(combat.player, playerPoiseThresholdReceipt(registries, {
      loadout: combat.loadout, relics: combat.player.relicIds || [], class: combat.player.classId,
      itemUpgradeLevels: combat.itemUpgradeLevels || {}, attributes: combat.attributes || null,
      derivedStatRuleSnapshot: combat.derivedStatRuleSnapshot || null,
      ...(Number.isInteger(combat.characterLevel) ? { level: { level: combat.characterLevel } } : {}),
    }).value);
  }
  // An older expanded save has Ward and no Poise: every combatant restores with a full Poise pool.
  refillWeaknesses(combat, combat.enemies, registries);
  for (const entity of [combat.player, ...(combat.enemies || [])]) {
    backfillPersistentPoise(combat, entity);
    // A snapshot from before Barrier became a status holds the numeric pool: it was a one-turn layer, so it is dropped (SPEC 4.1a).
    if (entity && 'barrier' in entity) delete entity.barrier;
  }
  const formationErrors = formationOccupancyProblems(combat);
  if (formationErrors.length) throw new Error(formationErrors.join('; '));
  return combat;
}

/**
 * Commit the one exact-snapshot record the run and slot summary both project.
 * Storage and RNG stamping remain createSaveManager responsibilities.
 */
export function commitCombatSnapshot({ run, combat, nodeId, encounterId }) {
  if (!run || typeof run !== 'object') throw new Error('Cannot save combat without a run');
  if (typeof nodeId !== 'string' || !nodeId) throw new Error('Combat save requires nodeId');
  if (typeof encounterId !== 'string' || !encounterId) throw new Error('Combat save requires encounterId');
  // A FINISHED FIGHT IS NOT A RESUME POINT. Restoring a snapshot whose result
  // is already set mounts a battlefield with nothing left to kill: no dispatch
  // reaches the branch that ends the combat, so the run never reaches its
  // spoils and the save cannot be played out of. The screen that used to allow
  // this (combat's menu stayed live through the victory hand-off and beat) no
  // longer does; this is the invariant itself, so no future caller can either.
  if (combat && combat.result) throw new Error(`Cannot save a combat that has already ended ('${combat.result}')`);
  const snapshot = serializeCombatSnapshot(combat);
  const player = combat.player;
  const permanent = player.liveStats?.base;
  if (combat.combatExpansionVersion === 2) {
    run.ashenBlight = structuredClone(combat.player.ashenBlight);
    run.ashenBlightBasePools = structuredClone(combat.player.baseResourceMaxima);
    run.energyMax = permanent?.energyMax ?? player.energyMax;
    run.drawPerTurn = permanent?.drawPerTurn ?? player.drawPerTurn;
  }
  run.loadout = structuredClone(combat.loadout);
  // Piles keep their combat lifecycle; the saved run deck only follows what
  // the current Core equipment lends, including removals and cards held aside.
  if (run.gameProfile?.foundation?.mode === 'configured' && gameModule(run, 'cards')?.mode === 'configured') {
    reconcileGrantedCards(combat.registries, run);
  }
  run.flasks = structuredClone(combat.player.flasks);
  run.flaskCharges = structuredClone(combat.player.flaskCharges);
  run.equipmentPoolDeficits = structuredClone(combat.equipmentPoolDeficits);
  run.itemUpgradeLevels = structuredClone(combat.itemUpgradeLevels || {});
  // Attribute-derived pool changes already travel in the saved formulas; only raw equipment bonuses belong in this addend.
  if (combat.equipmentChanged && run.loadout) {
    const mods = runMods(combat.registries, run.loadout, run.class, run);
    run.equipmentPoolBonuses = Object.fromEntries(EQUIPMENT_POOL_FIELDS.map(field => [field, mods[field]]));
  }
  delete run.armamentLevels;
  for (const field of ['hp', 'mana', 'stamina']) {
    const maxField = `max${field[0].toUpperCase()}${field.slice(1)}`;
    run[maxField] = permanent?.[maxField] ?? player[maxField];
    run[field] = permanent || field === 'stamina' ? Math.min(player[field], run[maxField]) : player[field];
  }
  run.combatEntered = { nodeId, encounterId, snapshot };
  return snapshot;
}
