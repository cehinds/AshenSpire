import { RUN_KEY, RUN_ARCHIVE_KEY, SLOTS, runKey, createArchiveStore } from './saveArchive.js';
import { createSpaceReclaimer } from './saveReclaim.js';
import { META_KEY, META_BACKUP_KEY, META_SCHEMA_VERSION, createMetaStore } from './saveMeta.js';
import { PROFILE_COPY_PREFIX, profileCopyKey, PROFILE_STAMP_PREFIX, PROFILE_COPY_GRACE_MS, createSharedProfileStore } from './saveSharedProfile.js';
export { RUN_KEY, RUN_ARCHIVE_KEY, SLOTS, runKey };
export { META_KEY, META_BACKUP_KEY, META_SCHEMA_VERSION };
export { PROFILE_COPY_PREFIX, profileCopyKey, PROFILE_STAMP_PREFIX, PROFILE_COPY_GRACE_MS };
import { gameModule, gameContent } from '../model/gameProfile.js';
import { validateVerifiedProfile as validateResolvedGameProfile } from '../model/verifiedProfiles.js';
import { migrateAbilityGrades } from '../model/abilityGrades.js';
// src/engine/save.js — run persistence with schema + content versioning
// (SPEC §3.12)
//
// Storage is injected so the module stays headless: the UI passes
// window.localStorage; tests pass a plain in-memory stub with the same
// getItem/setItem/removeItem shape. Saves that can't be trusted (unknown
// schemaVersion, corrupt JSON, dangling content ids after a content change)
// are ARCHIVED — moved aside, never silently deleted — and load returns null.
//
// PROFILE DURABILITY (#67). The meta record is the durable one: settings, run
// results, and the progress tally the unlocks are earned from — the thing that
// will hold a 2000-run character. It used to be treated as a cache while runs
// were treated as precious, forty lines apart in this file. Five properties now
// hold for it, and each one is a check in tools/profile-durability-probe.mjs:
//
//   1. schemaVersion is WRITTEN AND READ. Older: migrated, or refused BY NAME.
//      Newer: refused AND PRESERVED — an older build must never eat a profile
//      a newer build wrote.
//   2. Archives are KEYED and APPENDED, never overwritten — the second loss
//      must not erase the first.
//   3. A failed load is a NAMED, VISIBLE state (profileStatus()), never a fresh
//      profile wearing the same filename.
//   4. While a profile is unreadable the manager is QUARANTINED: no write may
//      overwrite the original bytes, because those bytes are the evidence for
//      every other failure.
//   5. The drawer has a HANDLE: listArchives / getArchive / exportArchive /
//      restoreProfile — preservation the player cannot reach is a kinder word
//      for lost.

import { retiredProfileReason } from '../model/retiredProfile.js';
import { storedGameProfile, expandStoredRun, HoldsSavedFight } from '../model/runStorage.js';
import { RepinRunRules } from '../model/runRuleCopies.js';
import {
  REPIN_KEEP,
  REPIN_TODAY,
} from '../model/saveUpgradeRules.js';
import { RepinReferenceProblems } from '../model/repinReferences.js';
import { gameProfileStatOptions } from '../model/gameProfileRun.js';
import {
  serializeRun,
  deserializeRun,
  initializeRunDerivedStats,
  initializeRunFlaskCharges,
  syncZones,
  RUN_SCHEMA_VERSION,
  RUN_SCHEMA_ACQUIRED_ARMOUR,
  FEATURE_UPGRADES_KEY,
} from '../model/state.js';
import { createEquipmentProfileRuleSnapshot, createLoadout, normalizeArmamentLocations } from '../model/loadout.js';
// Every composition step — plan, apply, restamp — through the ONE framework
// door (owner ruling), so the save/load path cannot split across the boundary.
import { stampDeck, WeaponDeckCompositionService, reconcileGrantedCardsInCombat } from '../framework/deckComposition.js';
import { healMissingSlotCells, trimExtraSets, isItemOwned } from '../model/loadout.js';
import { isPoolDeckMode, dealtAttackSlotCount, POOL_DECK_RULE } from '../model/cardRemoval.js';
import { initializeRunSmithing } from '../model/smithing.js';
import { normalizeRunAttributes } from '../model/attributes.js';
import { validateRunStartingKit } from '../model/startingKits.js';
import { openLedger, closeLedger, note, readLedger } from '../model/healLedger.js';
import { combatSnapshotReferenceProblems } from '../model/combatSnapshot.js';
import { assertSavedBossReferences } from '../model/map/mapReferences.js';
import { defaultSeatOrder, seatOrderProblems, seatAtTier } from '../model/seats.js';
import { refreshBossDestinationLabels } from '../model/bossDestinationLabels.js';
import { skillKindOf, rankUpKind } from '../model/skills.js';
import { classTreeRows, coreTagsTreeProblems, staleCoreTags } from '../model/classTree.js';
import { unknownSigilId, sigilRarityProblems } from '../model/sigils.js';
import { pruneUnknownAdditionOffers } from '../model/marketStock.js';
import { unknownConsumableId, unknownCompanionId } from '../model/consumables.js';
import { emptyEnemyKnowledge, enemyKnowledgeProblems, mergeEnemyKnowledge } from '../model/enemyKnowledgeProfile.js';
import { featureCatalog as shippedFeatureCatalog } from '../content/generated/featureCatalog.js';
import {
  NewerFeatureModelVersion,
  NewerFeatureModelVersionText,
} from '../model/features/featureMigrations.js';

// RUN_KEY, RUN_ARCHIVE_KEY, SLOTS and runKey live in saveArchive.js (re-exported below).
const HISTORY_LIMIT = 20;
// A re-pinned load that failed: nothing archived, the slot untouched, the caller loads the old pin.
export const REPIN_REFUSED_STATE = 'repin-refused';
const REPIN_OPEN_REFERENCES = "today's profile no longer has what the run holds open";
const REPIN_KEPT_FIELD = 'repinKeptRuleGroups';
const REPIN_WHY = "an old run moved onto this build's game profile: "
  + "its rules are today's, its own state kept";


/**
 * inlineRunJson(json, storage) → the run save with its profile reference
 * expanded to the profile itself, for anything that leaves this device (export,
 * transfer). A save with no reference, or one that cannot be expanded, comes back as it was.
 */
export function inlineRunJson(json, storage) {
  if (typeof json !== 'string' || !json.includes('gameProfileRef')) return json;
  const lookup = (hash) => {
    const raw = storage.getItem(profileCopyKey(hash));
    if (!raw) return null;
    try { const copy = JSON.parse(raw); return copy && copy.hash === hash ? copy : null; } catch { return null; }
  };
  try { return JSON.stringify(expandStoredRun(JSON.parse(json), lookup)); } catch { return json; }
}

const COMBAT_SNAPSHOT_PILE_ORDER = Object.freeze(['draw', 'hand', 'discard', 'exhaust']);

const HAND_SLOTS = ['rightHand', 'leftHand'];

// A configured birth kit is pinned by the class pack, not the legacy baseline kit sharing its UI
// identity. Current equipment may differ.
function checkConfiguredStartingKit(run, registries)
{
  const birth = run.startingKitSnapshot;
  const classRow = gameContent(run, 'classes')?.find((row) => row.id === birth?.classId);
  const fixed = classRow?.loadout;
  const handMoved = (hand) => (birth[hand] || null) !== (fixed[hand] || null);
  const kitDisagrees = !fixed
    || birth.id !== run.startingKitId
    || birth.classId !== run.class
    || HAND_SLOTS.some(handMoved);
  if (kitDisagrees)
  {
    throw new Error('Configured starting kit disagrees with the pinned class loadout');
  }
  const armaments = registries.equipment.armaments || [];
  for (const id of Object.values(fixed).filter(Boolean))
  {
    if (!armaments.some((row) => row.id === id))
    {
      throw new Error(`Configured starting kit has unknown armament '${id}'`);
    }
  }
}

function checkStartingKit(run, registries, loadMeta)
{
  if (gameModule(run, 'class-selection')?.mode === 'configured')
  {
    checkConfiguredStartingKit(run, registries);
    return;
  }
  const legacy = run.migratedFromRunSchemaVersion === 1;
  validateRunStartingKit(run, registries, loadMeta(), { legacy });
}

// A re-pin keeps a group's own rules when today's would change what the run earned.
function noteKeptRuleGroups(run, keptRuleGroups)
{
  for (const { groupId, reason } of keptRuleGroups)
  {
    note(run, {
      kind: 'write',
      site: 'runRuleCopies.js:RepinRunRules',
      field: `${REPIN_KEPT_FIELD}.${groupId}`,
      was: REPIN_TODAY,
      now: REPIN_KEEP,
      why: reason,
    });
  }
}

// A load moves the run onto the load registry's profile only when the caller named the saved hash.
function isRepin(pinned, registries, repinFrom)
{
  const currentHash = registries.gameProfile?.hash;
  const namedSavedHash = Boolean(repinFrom) && pinned.hash === repinFrom;
  return namedSavedHash && Boolean(currentHash) && currentHash !== repinFrom;
}

/**
 * A new authored profile is additive content, not grounds to discard an older
 * run. Adopt only missing profile rows from the current table; existing saved
 * rows remain authoritative and unknown saved rows still fail in the ordinary
 * snapshot validator.
 */
function hydrateMissingEquipmentProfiles(registries, snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)
      || !snapshot.profiles || typeof snapshot.profiles !== 'object' || Array.isArray(snapshot.profiles)) return [];
  const live = createEquipmentProfileRuleSnapshot(registries);
  const added = [];
  for (const [profileId, rule] of Object.entries(live.profiles)) {
    if (Object.hasOwn(snapshot.profiles, profileId)) continue;
    snapshot.profiles[profileId] = structuredClone(rule);
    added.push(profileId);
  }
  return added;
}

/**
 * The class tree's picks, by the run's own class (plan phase 5b): the picks
 * on the run, the picks a fight in progress carries, and the class a pending
 * draft names. The shape door proves the arrays; this door proves the tree.
 */
function classTreeReferenceProblems(run, registries) {
  const problems = coreTagsTreeProblems(registries, run.class, run.coreTags, 'coreTags');
  for (const [id, card] of Object.entries(run.classCards || {})) {
    if (!registries.classes.has(id)) problems.push(`classCards.${id} is an unknown class`);
    else problems.push(...coreTagsTreeProblems(registries, id, card.coreTags, `classCards.${id}.coreTags`));
    for (const armourId of card.armour || []) {
      if (armourId && !(registries.equipment?.armour || []).some((row) => row.classId === id && row.id === armourId)) problems.push(`classCards.${id}.armour names unknown armour '${armourId}'`);
    }
  }
  const snapshot = run.combatEntered && run.combatEntered.snapshot;
  if (snapshot) problems.push(...coreTagsTreeProblems(registries, run.class, snapshot.coreTags, 'combatEntered.snapshot.coreTags'));
  for (const draft of (run.pendingReward && run.pendingReward.rewards && run.pendingReward.rewards.classDrafts) || []) {
    if (draft && draft.classId !== run.class) problems.push(`class draft class '${draft.classId}' is not the run's class '${run.class}'`);
  }
  return problems;
}

export function PendingRewardReferenceProblems(pending, registries) {
  if (!pending) return [];
  const rewards = pending.rewards || {};
  const problems = [];
  for (const cardId of rewards.cardIds || []) {
    if (!registries.cards.has(cardId)) problems.push(`card '${cardId}' is unknown`);
  }
  for (const draft of rewards.classDrafts || []) {
    const tree = new Set(classTreeRows(registries, draft && draft.classId).map((row) => row.nodeId));
    if (!draft || !registries.classes.has(draft.classId)) problems.push(`class draft class '${draft && draft.classId}' is unknown`);
    for (const nodeId of (draft && draft.nodeIds) || []) {
      if (!tree.has(nodeId)) problems.push(`class draft node '${nodeId}' is not in the '${draft.classId}' tree`);
    }
  }
  for (const row of Array.isArray(rewards.levelCards) ? rewards.levelCards : []) {
    for (const cardId of (row && row.cardIds) || []) {
      if (!registries.cards.has(cardId)) problems.push(`level card '${cardId}' is unknown`);
    }
  }
  // A rank-up (SPEC §13.4o) belongs to a card-school track.
  for (const up of Array.isArray(rewards.skillRankUps) ? rewards.skillRankUps : []) {
    if (!up || !rankUpKind(skillKindOf(registries, up.skillId))) problems.push(`rank-up track '${up && up.skillId}' is not a card-school track`);
  }
  // An attribute pick (SPEC §13.4o) belongs to a known track and names known attributes.
  for (const pick of Array.isArray(rewards.skillAttributes) ? rewards.skillAttributes : []) {
    if (!pick || !skillKindOf(registries, pick.skillId)) problems.push(`attribute pick track '${pick && pick.skillId}' is unknown`);
    for (const id of (pick && pick.attributeIds) || []) if (!registries.attributes.ids().includes(id)) problems.push(`attribute pick attribute '${id}' is unknown`);
  }
  for (const row of rewards.classMilestoneRewards || []) {
    if (row.rewardKind === 'cards') for (const id of row.options || []) if (!registries.cards.has(id)) problems.push(`class milestone card '${id}' is unknown`);
    if (row.rewardKind === 'relic') for (const id of row.options || []) if (!registries.relics.has(id)) problems.push(`class milestone relic '${id}' is unknown`);
    if (row.rewardKind === 'feat') for (const id of row.options || []) if (!RETIRED_FEAT_IDS.includes(id) && !registries.classSkillFeats.some(feat => feat.id === id)) problems.push(`class milestone feat '${id}' is unknown`);
    if (row.rewardKind === 'attribute') for (const id of row.options || []) if (!registries.attributes.has(id)) problems.push(`class milestone attribute '${id}' is unknown`);
  }
  for (const draft of rewards.skillDrafts || []) {
    if (!draft || !skillKindOf(registries, draft.skillId)) problems.push(`skill draft track '${draft && draft.skillId}' is unknown`);
    for (const cardId of (draft && draft.cardIds) || []) {
      if (!registries.cards.has(cardId)) problems.push(`skill draft card '${cardId}' is unknown`);
    }
  }
  if (rewards.relicId && !registries.relics.has(rewards.relicId)) problems.push(`relic '${rewards.relicId}' is unknown`);
  for (const relicId of Array.isArray(rewards.relicChoices) ? rewards.relicChoices : []) {
    if (!registries.relics.has(relicId)) problems.push(`relic '${relicId}' is unknown`);
  }
  // SPEC §15.4: a dropped legendary sigil (its rarity is sigilRarityProblems').
  if (rewards.sigilId && !registries.sigils.has(rewards.sigilId)) problems.push(`sigil '${rewards.sigilId}' is unknown`);
  if (rewards.flaskId && !registries.flasks.has(rewards.flaskId)) problems.push(`flask '${rewards.flaskId}' is unknown`);
  if (rewards.armamentId
      && !(registries.equipment.armaments || []).some((piece) => piece.id === rewards.armamentId)) {
    problems.push(`armament '${rewards.armamentId}' is unknown`);
  }
  return problems;
}

// Status ids retired from the game (glassCannon went with Custom Climb, 2026-11-05). A saved fight may still
// carry one; it is dropped on load, BEFORE the snapshot reference check, so the save is not archived for it.
// Only ids named here are dropped: any other unknown status id is still refused.
const RETIRED_STATUS_IDS = ['glassCannon'];
function dropRetiredStatuses(run) {
  for (const holder of [run.combatEntered, run.combatPendingOutcome]) {
    const snapshot = holder?.snapshot;
    if (!snapshot) continue;
    for (const entity of [snapshot.player, ...(Array.isArray(snapshot.enemies) ? snapshot.enemies : [])]) {
      if (!entity?.statuses || typeof entity.statuses !== 'object') continue;
      for (const id of RETIRED_STATUS_IDS) delete entity.statuses[id];
    }
  }
}

// Class-skill feats retired from the game (the crit feats, owner 2026-11-20: crits are gone from Core). A run
// saved while a class milestone offered one still names it in that offer and in its pending reward row. Only an
// offer that a pending row still references is healed: the retired option is dropped from the row and its offer
// together (with the paired choiceIds/abilityRanks entries), BEFORE the pending reference check, so the save is
// not archived. A row left with no option is removed and its offer kept as saved (no row reads it any more).
// An offer whose grant was already taken is never touched: classMilestoneProblems requires its selection to stay
// in offer.options. Only ids named here are dropped: any other unknown feat id is still refused.
export const RETIRED_FEAT_IDS = Object.freeze(['reaverKeenBlade', 'reaverBloodDiscipline', 'reaverMasteryFocus',
  'starseerClearSky', 'starseerRitualPrecision', 'starseerMasteryFocus', 'rogueMeasuredPoint', 'rogueKnifeWork',
  'rogueMasteryFocus', 'heraldBlightPrecision', 'heraldOathEdge', 'heraldMasteryFocus', 'bladeCritical']);
function withoutRetiredFeats(row) {
  if (!row || row.rewardKind !== 'feat' || !Array.isArray(row.options)) return row;
  const keep = row.options.map((id, index) => (RETIRED_FEAT_IDS.includes(id) ? -1 : index)).filter(index => index >= 0);
  if (keep.length === row.options.length) return row;
  const next = { ...row, options: keep.map(index => row.options[index]) };
  for (const key of ['choiceIds', 'abilityRanks']) if (Array.isArray(row[key])) next[key] = keep.map(index => row[key][index]);
  return next;
}
function grantTaken(run, receiptId) {
  return Object.values(run?.classMilestones || {}).some(row => Object.values(row?.grants || {})
    .some(grant => grant?.id === receiptId && grant.state !== 'pending'));
}
export function DropRetiredFeatOptions(run) {
  const rows = run?.pendingReward?.rewards?.classMilestoneRewards;
  if (!Array.isArray(rows)) return;
  const offers = run.classMilestoneOffers && typeof run.classMilestoneOffers === 'object' ? run.classMilestoneOffers : null;
  const kept = [];
  for (const row of rows) {
    const next = withoutRetiredFeats(row);
    if (next === row || grantTaken(run, row.receiptId)) { kept.push(row); continue; }
    if (!next.options.length) continue;
    kept.push(next);
    if (offers && offers[row.receiptId]) offers[row.receiptId] = withoutRetiredFeats(offers[row.receiptId]);
  }
  run.pendingReward.rewards.classMilestoneRewards = kept;
}

/**
 * Migrate one exact active-combat snapshot through the same weapon-package
 * composer as an ordinary run. The snapshot loadout is authoritative while a
 * combat is active; the top-level run loadout is only its persisted projection.
 * Work on a clone so a refused plan cannot leave a partially rebound snapshot.
 */
function migrateCombatSnapshotWeaponCards(registries, run) {
  const stored = run.combatEntered?.snapshot;
  if (!stored) return;
  const snapshot = structuredClone(stored);
  const hadSnapshotLevels = snapshot.itemUpgradeLevels !== undefined || snapshot.armamentLevels !== undefined;
  const snapshotLevels = { ...(snapshot.itemUpgradeLevels || {}) };
  for (const [id, level] of Object.entries(snapshot.armamentLevels || {})) {
    const itemRef = `armament/${id}`;
    if (Object.hasOwn(snapshotLevels, itemRef) && snapshotLevels[itemRef] !== level) {
      throw new Error(`combat snapshot Smithing level conflict for '${itemRef}'`);
    }
    snapshotLevels[itemRef] = level;
  }
  const runLevels = run.itemUpgradeLevels || {};
  if (!hadSnapshotLevels) Object.assign(snapshotLevels, runLevels);
  for (const itemRef of new Set([...Object.keys(snapshotLevels), ...Object.keys(runLevels)])) {
    if ((snapshotLevels[itemRef] || 0) !== (runLevels[itemRef] || 0)) {
      throw new Error(`combat snapshot item upgrade level '${itemRef}' disagrees with the run`);
    }
  }
  const attacks = COMBAT_SNAPSHOT_PILE_ORDER
    .flatMap((pile) => snapshot.piles[pile])
    .filter((card) => card.equipmentRole === 'attack');

  if (snapshot.loadout === null) {
    if (attacks.length) throw new Error('combat snapshot has generated attack slots but no authoritative loadout');
    return;
  }

  const classId = snapshot.player?.classId || run.class;
  // Reconcile granted/weaponArt instances BEFORE flattening for the stamp:
  // the pile stamp below is a subset call, and a package whose grants or arts
  // changed between save and load must sweep stale instances out of the
  // resumed fight and land newly-granted ones in the discard pile — stamped
  // by the same pass as every other card. The same door a live mid-combat
  // swap goes through.
  // The mounts travel too, or an extracted art comes back at this door: the
  // snapshot's own record wins, a fight saved before mounts existed reads the
  // run's, and neither is written back — a load must not rewrite a snapshot
  // it understands (tools/weapon-card-packages.mjs holds that line).
  const itemMounts = snapshot.itemMounts !== undefined ? snapshot.itemMounts : run.itemMounts;
  // A Sealed/Draft fight keeps its dealt piles: no lent card is dealt into a
  // resumed fight either (model/cardRemoval.js). The run's own deck mode
  // decides; the snapshot's flag was cross-checked against it at the door.
  const poolDeck = isPoolDeckMode(run);
  const lentBefore = poolDeck ? COMBAT_SNAPSHOT_PILE_ORDER.flatMap((pile) => snapshot.piles[pile]).filter(isItemOwned).map((c) => c.instanceId) : [];
  const grantRun = {
    class: classId,
    loadout: snapshot.loadout,
    itemMounts,
    sideboard: run.sideboard,
    sideboardedEquipmentCardIds: snapshot.sideboardedEquipmentCardIds,
    ...(poolDeck ? { poolDeck: true } : {}),
    ...(run.startingDeckDeployed === true ? { startingDeckDeployed: true } : {}),
  };
  reconcileGrantedCardsInCombat(registries, grantRun, snapshot.piles);
  const lentAfter = new Set(COMBAT_SNAPSHOT_PILE_ORDER.flatMap((pile) => snapshot.piles[pile]).filter(isItemOwned).map((c) => c.instanceId));
  const swept = lentBefore.filter((id) => !lentAfter.has(id));
  if (swept.length) {
    note(run, {
      kind: 'heal',
      site: 'save.js:sweepPoolDeckLentCards',
      field: 'combatEntered.snapshot.piles',
      was: swept,
      now: [],
      why: `a ${run.custom?.deckMode || 'pool'} fight saved by an older build held cards its equipment lent at a mid-fight swap; a dealt deck holds none, so they are swept`,
    });
  }
  const cards = COMBAT_SNAPSHOT_PILE_ORDER.flatMap((pile) => snapshot.piles[pile]);
  // THE BIRTH QUOTA REACHES THE MIGRATION TOO. Persisting it on the run and the
  // combat snapshot is only half the job: this door builds its own plan and
  // hands stampDeck its own synthetic run, so without it a fight saved after a
  // grant-bearing swap replans from the CURRENT loadout and the load is
  // rejected — the run archived for a mismatch it did not have when saved. The
  // snapshot's own number wins; a fight saved before the field existed falls
  // back to the run's, and a run older than both replans as it always did.
  const bornWith = Number.isFinite(snapshot.equipmentAttackSlotCount)
    ? snapshot.equipmentAttackSlotCount
    : (Number.isFinite(run.equipmentAttackSlotCount) ? run.equipmentAttackSlotCount : undefined);
  const plan = WeaponDeckCompositionService.buildEquippedWeaponCardPlan(registries, snapshot.loadout, classId, { attackSlotCount: bornWith, removedAttackSlotIds: snapshot.removedAttackSlotIds ?? run.removedAttackSlotIds });
  // Full-pile order is the one legacy assignment door: draw, hand, discard,
  // exhaust. No card moves; missing ids bind once to attack:0..N-1. Applying
  // even when zero attacks were recognized keeps the authored count fail closed.
  WeaponDeckCompositionService.applyEquippedWeaponCardPlan(plan, cards);
  stampDeck(registries, {
    // The profile rides along so a configured (Core 2) fight's piles are left
    // exactly as saved — the legacy carrier stamp (damageSchool,
    // exposureBuildupPerHit) is for legacy profiles — and a restored fight
    // serializes as it was saved (SPEC 3.12).
    gameProfile: run.gameProfile,
    class: classId,
    loadout: snapshot.loadout,
    attributes: snapshot.attributes || run.attributes,
    itemUpgradeLevels: runLevels,
    equipmentProfileRuleSnapshot: snapshot.equipmentProfileRuleSnapshot || run.equipmentProfileRuleSnapshot,
    equipmentPoolDeficits: snapshot.equipmentPoolDeficits || {},
    equipmentAttackSlotCount: bornWith,
    removedAttackSlotIds: snapshot.removedAttackSlotIds ?? run.removedAttackSlotIds,
    // The run's own stat rows price the ratings the stamp writes.
    derivedStatRuleSnapshot: snapshot.derivedStatRuleSnapshot || run.derivedStatRuleSnapshot,
    level: run.level,
    itemMounts,
    ...(poolDeck ? { poolDeck: true } : {}),
    deck: cards,
  }, cards, {
    adoptEquipmentBonuses: false,
    reconcileEquipmentPools: false,
  });
  snapshot.itemUpgradeLevels = structuredClone(runLevels);
  delete snapshot.armamentLevels;
  // The rule rides the snapshot from here on: a fight saved before the fix
  // has no flag, and restoreCombatSnapshot builds the live combat from the
  // snapshot alone, so its next mid-fight swap would deal lent cards.
  if (poolDeck) snapshot.poolDeck = true;

  // Commit only after validation and every pile rebind succeed. Resume then
  // observes the exact same loadout in run state and restored combat state.
  run.combatEntered.snapshot = snapshot;
  run.loadout = structuredClone(snapshot.loadout);
}

const FEATURE_UPGRADE_SITE = 'featureMigrations.js:MigrateRunFeatures';
const FEATURE_UPGRADE_FIELD = 'featureModelVersions';
const FEATURE_UPGRADE_WHY = 'an older build saved this feature; its saved fields were stepped up';
function noteFeatureUpgrades(run, upgrades)
{
  for (const upgrade of upgrades)
  {
    note(run, {
      kind: 'write',
      site: FEATURE_UPGRADE_SITE,
      field: `${FEATURE_UPGRADE_FIELD}.${upgrade.featureId}`,
      was: upgrade.from,
      now: upgrade.to,
      why: FEATURE_UPGRADE_WHY,
    });
  }
}

// True when a newer build wrote this parsed run's schema.
function newerSchema(parsed)
{
  return Number.isInteger(parsed.schemaVersion) && parsed.schemaVersion > RUN_SCHEMA_VERSION;
}

// newerRunSchemaVersion(json) → the save's schemaVersion when a NEWER build
// wrote it, else null. Corrupt JSON is null here: it is refused and archived by
// the ordinary door, which names why.
function newerRunSchemaVersion(json) {
  let v;
  try { v = JSON.parse(json)?.schemaVersion; } catch { return null; }
  return Number.isInteger(v) && v > RUN_SCHEMA_VERSION ? v : null;
}

/**
 * isStorageFullError(error) → true when a storage write failed because the
 * browser's quota is used up: the standard DOMException QuotaExceededError (also
 * code 22 / 1014), and Firefox's NS_ERROR_DOM_QUOTA_REACHED.
 */
export function isStorageFullError(error) {
  if (!error) return false;
  return error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED'
    || error.code === 22 || error.code === 1014;
}

/**
 * createSaveManager(storage) → { saveRun, loadRun, clearRun, hasRun, slotSummary,
 *                                listSlots, loadMeta, saveMeta, recordResult }
 */
export function createSaveManager(
  storage,
  {
    readOnlyProfile = false,
    featureCatalog = shippedFeatureCatalog,
  } = {},
)
{
  if (!storage || typeof storage.getItem !== 'function') {
    throw new Error('createSaveManager requires a storage with getItem/setItem/removeItem');
  }

  const { readArchiveIndex, writeArchiveEntry, makeArchiveId, archive, archiveMeta } = createArchiveStore(storage, {
    readOnlyProfile,
    collectProfileCopies: () => collectProfileCopies(), // the shared-profile sweep, defined below
  });

  // ---- profile load state (properties 3 and 4) ----------------------------
  // `status` is the named, visible state a failed load leaves behind, and the
  // quarantine flag is what stops the next ordinary settings write from
  // destroying the original bytes.
  // ONE object, shared with the meta store (saveMeta.js) and this manager's methods below: a
  // destructured copy of a primitive here would silently break the shared freeze.
  const profileState = {
    status: { ok: true, state: 'ok', reason: null, archiveId: null, recoveredFrom: null },
    quarantined: false,
  };

  // ---- THE RUN'S NAMED, VISIBLE STATE (the run-side twin of profileStatus) --
  // Property 3 above — "a failed load is a NAMED, VISIBLE state, never a fresh
  // profile wearing the same filename" — has been true of the PROFILE since #67
  // and was never true of the RUN. A run whose allocation, loadout or flask
  // ledger was missing came back healed, plausible, and completely silent; a
  // caller could not tell it from a clean load. `runStatus()` is that state.
  // It is not a refusal and it is not a gate: the heals still heal, and
  // tests/engine.test.js 28 and 50 stay green. It is the door saying what it
  // did. One home for the mechanic: src/model/healLedger.js.
  let runStatusRecord = { state: 'none', reason: 'no run has been loaded in this session', ledger: null };

  const {
    parseMeta, readMetaFrom, migrateMeta, freshMeta, saveMetaInternal, replacePrimaryWith, ensureProfile,
  } = createMetaStore(storage, { readOnlyProfile, archiveMeta, profileState });

  const {
    readSharedProfile, hasVerifiedCopy, touchProfileStamp, ensureSharedProfile, storageNames, canEnumerate,
    referencedProfileHashes, stampFresh, dropProfileCopy, collectProfileCopies, refHashOf, REF_PATTERN, forgetVerifiedCopy,
  } = createSharedProfileStore(storage);

  const {
    canonical, recompactedRunJson, swapKey, swapArchiveSave, bootstrapSharedProfile, reclaimStoredSpace,
  } = createSpaceReclaimer(storage, { readSharedProfile, ensureSharedProfile, collectProfileCopies });

  return {
    /**
     * ensureProfile() → { created, ok, reason? }. Creates the durable profile if
     * this browser has none; a no-op when one exists. See the block above.
     */
    ensureProfile,

    /** Persist after every committed choice (SPEC §3.12). Stamps RNG counters. */
    saveRun(run, rng, slot = 1) {
      if (rng) run.streamCounters = rng.getCounters();
      ensureProfile(); // a stored run implies a stored profile — never the other way round
      // W1l–W1r: the slot says when it was last written. Stamped only when the
      // write lands, so a full store cannot leave a run claiming a save it lost.
      const previous = run.savedAt;
      run.savedAt = new Date().toISOString();
      try {
        const json = serializeRun(run, { hasCopy: hasVerifiedCopy });
        // Exactly the bytes this build's predecessor wrote: the profile inline.
        const inlineJson = () => serializeRun(run, { inline: true });
        const needsCopy = json.includes('"gameProfileRef":{') && run.gameProfile;
        const before = refHashOf(storage.getItem(runKey(slot)));
        let createdCopy = null;
        const write = () => {
          // The shared copy lands first: a slot never names a profile that is not kept.
          const wrote = needsCopy ? ensureSharedProfile(run.gameProfile) : false;
          if (wrote) createdCopy = run.gameProfile.hash;
          storage.setItem(runKey(slot), json);
          // Another tab's collection may have run between the copy and the slot: the slot now names a
          // copy that is gone, so put it back (from the live profile) before anything can depend on it.
          if (needsCopy && storage.getItem(profileCopyKey(run.gameProfile.hash)) === null) { forgetVerifiedCopy(run.gameProfile.hash); ensureSharedProfile(run.gameProfile); }
          if (wrote || before !== (needsCopy ? run.gameProfile.hash : null)) collectProfileCopies();
        };
        try {
          write();
        } catch (error) {
          // A full store gets ONE retry after the game's own bytes are packed
          // smaller (lossless; see reclaimStoredSpace). If that frees nothing,
          // or the retry is still refused, the error reaches the caller, which
          // tells the player: the run in memory is ahead of the slot.
          if (!isStorageFullError(error)) throw error;
          // Never refuse a save the old code would have taken: reclaim, retry,
          // and as the last resort store the slot inline as before.
          reclaimStoredSpace(slot, needsCopy ? run.gameProfile : null);
          try {
            write();
          } catch (retryError) {
            if (!isStorageFullError(retryError) || !needsCopy) throw retryError;
            // The copy THIS attempt wrote is unreferenced and inside its grace: it would take the room the
            // inline save (which the old code accepted) needs. Give it back first.
            if (createdCopy && canEnumerate() && !referencedProfileHashes().has(createdCopy)) dropProfileCopy(createdCopy);
            try { storage.setItem(runKey(slot), inlineJson()); collectProfileCopies(); } catch { throw error; }
          }
        }
      } catch (error) { run.savedAt = previous; throw error; }
    },

    /**
     * loadRun(registries, slot?) → run | null. Refuses and archives: corrupt
     * JSON, unknown schemaVersion, or (on contentVersion mismatch) any deck/
     * relic/flask id that no longer resolves against the current registries.
     * A schemaVersion NEWER than this build is refused and left in the slot.
     */
    // Read the pinned selection before reference validation. Never mutates,
    // migrates or archives a slot; the caller must resolve/verify the snapshot.
    peekRunGameProfile(slot = 1) {
      const json = storage.getItem(runKey(slot));
      if (!json) return null;
      const snapshot = storedGameProfile(JSON.parse(json), readSharedProfile);
      return snapshot ? validateResolvedGameProfile(snapshot) : null;
    },

    // Whether the slot holds a saved fight, read before any load; never mutates the slot.
    peekRunHoldsFight(slot = 1)
    {
      const json = storage.getItem(runKey(slot));
      return Boolean(json) && HoldsSavedFight(JSON.parse(json));
    },

    loadRun(registries, slot = 1, {
      repinFrom = /** @type {string | null} */ (null),
      saveUpgrades = registries.balance?.saveUpgrades,
    } = {})
    {
      const json = storage.getItem(runKey(slot));
      if (!json) {
        runStatusRecord = { state: 'none', reason: `slot ${slot} is empty`, ledger: null };
        return null;
      }
      // Profile mismatch is recoverable: preserve the original bytes instead
      // of archiving a slot against the wrong content registry.
      let pinned = null;
      let parsedForProfile = null;
      let repinning = false;
      let keptRuleGroups = [];
      // A re-pinned load never archives: the run loaded fine on its own pin before this build.
      const refuseLoad = (reason, loadedRun) =>
      {
        const ledger = readLedger(loadedRun, { currentSchemaVersion: RUN_SCHEMA_VERSION });
        if (repinning)
        {
          runStatusRecord = {
            state: REPIN_REFUSED_STATE,
            reason,
            ledger,
            archiveId: null,
          };
          return null;
        }
        const archiveId = archive(json, reason, slot);
        runStatusRecord = {
          state: 'archived',
          reason,
          ledger,
          archiveId,
        };
        return null;
      };
      try { parsedForProfile = JSON.parse(json); } catch { /* Legacy malformed JSON follows the existing archive path below. */ }
      try {
        // A reference (`gameProfileRef`) resolves from THIS build's catalog; one
        // it cannot resolve is a profile mismatch, kept in the slot like any other.
        if (parsedForProfile) pinned = storedGameProfile(parsedForProfile, readSharedProfile);
        if (pinned) {
          validateResolvedGameProfile(pinned);
          // Core 2 is the only supported game: a retired profile is refused like a mismatch, bytes kept.
          if (retiredProfileReason(pinned)) throw new Error(`retired game mode: ${retiredProfileReason(pinned)}`);
          repinning = isRepin(pinned, registries, repinFrom);
          if (repinning && HoldsSavedFight(parsedForProfile))
          {
            throw new Error('A run with a saved fight keeps its own game profile');
          }
          if (registries.gameProfile?.hash !== pinned.hash && !repinning)
          {
            throw new Error('Pinned game profile does not match the load registry');
          }
        } else if (parsedForProfile && registries.gameProfile) {
          // A run with no pinned profile predates game profiles (legacy). Under the Core 2
          // registries the game always loads with, it is refused and kept, never migrated,
          // archived or imported (saveTransfer validates imports through this same load).
          throw new Error(`retired game mode: ${retiredProfileReason(null)}`);
        }
      } catch (error) {
        const state = repinning
          ? REPIN_REFUSED_STATE
          : 'profile-mismatch';
        runStatusRecord = { state, reason: error.message, ledger: null };
        return null;
      }
      // A run written by a NEWER build: refuse AND PRESERVE, the run-side twin
      // of the profile's 'newer' state. Archiving would clear the slot, and the
      // player who goes back to the newer build would find their climb gone.
      // Nothing is archived and nothing is moved; the bytes stay in the slot.
      const newerVersion = newerRunSchemaVersion(json);
      if (newerVersion !== null) {
        runStatusRecord = { state: 'newer', reason: `run schemaVersion ${newerVersion} is newer than this build (${RUN_SCHEMA_VERSION})`, ledger: null, archiveId: null };
        return null;
      }
      // A feature saved at a model version this build lacks: refused and kept the same way.
      const newerFeature = parsedForProfile
        ? NewerFeatureModelVersion(parsedForProfile, featureCatalog)
        : null;
      if (newerFeature !== null)
      {
        runStatusRecord = {
          state: 'newer',
          reason: NewerFeatureModelVersionText(featureCatalog, newerFeature),
          ledger: null,
          archiveId: null,
        };
        return null;
      }
      let run;
      let trimmedLoadout = [];
      let featureUpgrades = [];
      try {
        run = deserializeRun(
          json,
          readSharedProfile,
          {
            featureCatalog,
            keepFeatureUpgrades: true,
          },
        );
        featureUpgrades = run[FEATURE_UPGRADES_KEY] ?? [];
        delete run[FEATURE_UPGRADES_KEY];
        if (repinning)
        {
          keptRuleGroups = RepinRunRules(
            run,
            registries,
            this.loadMeta().settings || {},
            saveUpgrades,
          );
        }
        // A run saved while LAN co-op existed may carry its host-held card
        // receipts. Co-op is gone (owner, 2026-10-31); the run is a solo run, so
        // the field is dropped here, once, and the save loads as it always did.
        delete run.coopLevelCards;
        // SPEC §13.4: a save from before seats climbs the order it was already
        // climbing — the default — and nothing else about it moves, no draw.
        // A save that HAS an order must name every seat once, or it is a
        // dangling id and refused like any other (§3.12).
        if (!Array.isArray(run.seatOrder)) run.seatOrder = defaultSeatOrder(registries);
        const seatProblems = seatOrderProblems(run.seatOrder, registries);
        if (seatProblems.length) throw new Error(`Malformed run save: ${seatProblems.join('; ')}`);
        const mapAct = run.actNumber;
        assertSavedBossReferences(registries, run.mapGraph, { seat: seatAtTier(run.seatOrder, mapAct), tier: mapAct });
        run.mapGraph = refreshBossDestinationLabels(registries, run.mapGraph, mapAct);
        // A hand slot carried three weapon sets until 2026-11-01 and carries one
        // now. A save that holds a piece in set 2 or 3 (or an active set past the
        // first) keeps the piece: it moves to storage, the extra cells are cut,
        // and the active set is set 1. This runs BEFORE the snapshot reference
        // check, which requires exactly `slot.sets` positions and would archive
        // every fight an older build saved with its three cells. The ledger is
        // not open yet, so the note is written below, once it is.
        dropRetiredStatuses(run);
        DropRetiredFeatOptions(run);
        trimmedLoadout = [
          ...trimExtraSets(registries, run.loadout),
          ...[run.combatEntered, run.combatPendingOutcome]
            .map((holder) => holder && holder.snapshot && holder.snapshot.loadout ? trimExtraSets(registries, holder.snapshot.loadout) : [])
            .flat(),
        ];
        const snapshotReferenceProblems = [
          ...combatSnapshotReferenceProblems(run.combatEntered?.snapshot, registries),
          ...combatSnapshotReferenceProblems(run.combatPendingOutcome?.snapshot, registries),
        ];
        if (snapshotReferenceProblems.length) {
          throw new Error(`Malformed combat snapshot references: ${snapshotReferenceProblems.join('; ')}`);
        }
        const pendingReferenceProblems = PendingRewardReferenceProblems(run.pendingReward, registries);
        if (pendingReferenceProblems.length) {
          throw new Error(`Malformed pending reward references: ${pendingReferenceProblems.join('; ')}`);
        }
        const treeProblems = classTreeReferenceProblems(run, registries);
        if (treeProblems.length) throw new Error(`Malformed class tree references: ${treeProblems.join('; ')}`);
        // THE DOOR OPENS HERE — after the shape is proven, before the first
        // heal can fire. `savedSchemaVersion` is what the FILE said, not what
        // the migration stamped, because "did a heal fire on a current-schema
        // save" is the whole question and the stamp would erase it.
        openLedger(run, 'loadRun', run.migratedFromRunSchemaVersion === undefined
          ? RUN_SCHEMA_VERSION : run.migratedFromRunSchemaVersion);
        if (run.migratedFromRunSchemaVersion !== undefined) {
          note(run, {
            kind: 'write',
            site: 'state.js:migrateRunSchema',
            field: 'schemaVersion',
            was: run.migratedFromRunSchemaVersion,
            now: RUN_SCHEMA_VERSION,
            why: 'an older build wrote this save; the schema stamp was brought forward',
          });
        }
        if (repinning)
        {
          note(run, {
            kind: 'overwrite',
            site: 'save.js:loadRun',
            field: 'gameProfile',
            was: repinFrom,
            now: registries.gameProfile.hash,
            why: REPIN_WHY,
          });
          noteKeptRuleGroups(run, keptRuleGroups);
        }
        noteFeatureUpgrades(run, featureUpgrades);
        if (trimmedLoadout.length) {
          note(run, {
            kind: 'overwrite',
            site: 'save.js:loadRun',
            field: 'loadout.sets',
            was: trimmedLoadout,
            now: { sets: run.loadout?.sets, storage: run.loadout?.storage },
            why: 'a hand slot now carries one set; armaments held in a later set were moved to storage and the active set was reset to the first',
          });
        }
        // Plan phase 3a: `zones`/`collection` are a projection of the legacy
        // fields and were re-derived at the migration door; a save whose
        // carried projection disagreed (an edit by hand — serializeRun cannot
        // write one) is noted here, where the ledger is open, never refused.
        if (run.reprojectedZones !== undefined) {
          note(run, {
            kind: 'overwrite',
            site: 'state.js:migrateRunSchema',
            field: 'zones',
            was: run.reprojectedZones,
            now: { zones: run.zones, collection: run.collection },
            why: 'the saved zones disagreed with the class, loadout, relics and deck they are projected from; those fields own the truth until phase 3b, so the projection was re-derived',
          });
          delete run.reprojectedZones;
        }
        // Plan phase 5b: a class-tree pick no tree holds any more — a content
        // update renamed or dropped the node — is stale, not a tamper (another
        // class's node is refused above). It is dropped here, where the ledger
        // is open, from the run and from a fight in progress; the rest stay.
        for (const [holder, field] of [[run, 'coreTags'], [run.combatEntered && run.combatEntered.snapshot, 'combatEntered.snapshot.coreTags']]) {
          const stale = holder ? staleCoreTags(registries, run.class, holder.coreTags) : [];
          if (!stale.length) continue;
          const was = [...holder.coreTags];
          holder.coreTags = holder.coreTags.filter((id) => !stale.includes(id));
          note(run, {
            kind: 'overwrite',
            site: 'save.js:loadRun',
            field,
            was,
            now: [...holder.coreTags],
            why: `the class tree of '${run.class}' no longer holds ${stale.map((id) => `'${id}'`).join(', ')}: the pick was dropped, the rest kept`,
          });
        }
        // A sigil id this build does not know (SPEC §14.3) is refused by name:
        // it would be a carried item with no row to show or install.
        const strangeSigil = unknownSigilId(registries, run);
        if (strangeSigil) throw new Error(`sigil '${strangeSigil}' is unknown to this build`);
        // SPEC §15.4, rarity at every door: every legendary-only position names
        // a legendary, no other position holds one, and the attuned list fits
        // the run's own frozen attuneMax and is what a fight in progress carries.
        const rarityProblems = sigilRarityProblems(registries, run);
        if (rarityProblems.length) throw new Error(`Malformed sigils: ${rarityProblems.join('; ')}`);
        // A run owns its creation grant and acquired armour, including shared
        // sets. Older saves may wear a set without recording that acquisition;
        // preserve it here before it can disappear after unequipping.
        // ownership() stays pure.
        // A save from before v27 also owned every blank-unlock set of its class
        // (shared sets and the baseline), worn or not; it keeps them. Those rows
        // are marked `legacy`: the old rule never let them be sold.
        if (run.loadout && run.loadout.sets) {
          const worn = new Set((run.loadout.sets.armor || []).filter(Boolean));
          const grant = run.loadout.creationArmourGrant;
          const predatesAcquiredArmour = run.migratedFromRunSchemaVersion !== undefined
            && run.migratedFromRunSchemaVersion < RUN_SCHEMA_ACQUIRED_ARMOUR;
          const ownedBeforeAcquiredArmour = (piece) => predatesAcquiredArmour && !piece.unlock;
          for (const piece of registries.equipment.armour || []) {
            if (piece.classId !== run.class) continue;
            if (!worn.has(piece.id) && !ownedBeforeAcquiredArmour(piece)) continue;
            if (grant && grant.classId === piece.classId && grant.id === piece.id) continue;
            const bought = Array.isArray(run.loadout.boughtArmour) ? run.loadout.boughtArmour : (run.loadout.boughtArmour = []);
            if (!bought.some((row) => row && row.classId === piece.classId && row.id === piece.id)) {
              bought.push(ownedBeforeAcquiredArmour(piece)
                ? { classId: piece.classId, id: piece.id, legacy: true }
                : { classId: piece.classId, id: piece.id });
            }
          }
        }
        // So is a bought armour set (SPEC §14.3, `loadout.boughtArmour`): a set
        // this build has no row for, for that class, would vanish from the
        // run's wardrobe without a word (Codex, on #1374).
        const strangeArmour = (run.loadout?.boughtArmour || []).find((row) => !(registries.equipment.armour || []).some((piece) => piece.classId === row.classId && piece.id === row.id));
        if (strangeArmour) throw new Error(`bought armour '${strangeArmour.id}' (class '${strangeArmour.classId}') is unknown to this build`);
        // An UNSOLD offer is not owned: one for a sigil or an armour set this
        // build no longer has is pruned from the saved shelf, never rerolled,
        // and the run loads (Codex, on #1374; coordinator ruling).
        // An OWNED consumable or companion this build does not know (SPEC
        // §14.3) is refused by name, as an owned sigil is: a count with no row
        // to read or spend, an ally with no rule to mount.
        const strangeConsumable = unknownConsumableId(registries, run);
        if (strangeConsumable) throw new Error(`consumable '${strangeConsumable}' is unknown to this build`);
        const strangeCompanion = unknownCompanionId(registries, run);
        if (strangeCompanion) throw new Error(`companion '${strangeCompanion}' is unknown to this build`);
        const known = {
          sigilKnown: (id) => registries.sigils.has(id),
          armourKnown: (classId, id) => (registries.equipment.armour || []).some((piece) => piece.classId === classId && piece.id === id),
          consumableKnown: (id) => registries.consumables.has(id),
          companionKnown: (id) => registries.companions.has(id),
          eventKnown: (id) => registries.events.has(id),
          // The blacksmith's rack (SPEC §14.4): an unsold armament this build
          // no longer has is pruned, like any unsold market offer.
          armamentKnown: (id) => (registries.equipment.armaments || []).some((piece) => piece.id === id),
          // The master's art shelf and lesson rolls (SPEC §14.5): an unsold
          // art or a rolled card this build no longer has is pruned.
          cardKnown: (id) => registries.cards.has(id),
        };
        const stocks = [['shopStock', run.shopStock]];
        for (const [field, stock] of stocks) {
          const removed = pruneUnknownAdditionOffers(stock, known);
          if (!removed.length) continue;
          note(run, {
            kind: 'overwrite',
            site: 'save.js:loadRun',
            field,
            was: removed,
            now: null,
            why: `this build no longer has ${removed.map((row) => `${row.shelf} '${row.id}'${row.classId ? ` (class '${row.classId}')` : ''}`).join(', ')}: the unsold offer was pruned, nothing rerolled`,
          });
        }
        normalizeRunAttributes(run, registries);
        // A re-pinned run keeps the kit it was born with, even if the class loadout moved since.
        if (!repinning && !run.startingKitProfileHash)
        {
          checkStartingKit(run, registries, () => this.loadMeta());
        }
      } catch (e) {
        const reason = e && e.message ? e.message : 'corrupt save';
        return refuseLoad(reason, run);
      }
      const contentChanged = run.contentVersion !== registries.contentVersion;
      // A re-pin checks every held id on the new profile, even when contentVersion is unchanged.
      if (contentChanged || repinning) {
        const dangling =
          [...(run.deck || []), ...(run.sideboard || [])].find((c) => !registries.cards.has(c.cardId)) ||
          (run.relics || []).find((id) => !registries.relics.has(id)) ||
          (run.flasks || []).find((f) => !registries.flasks.has(f.flaskId));
        if (dangling) {
          const reason = `contentVersion ${run.contentVersion} → ${registries.contentVersion}: dangling id`;
          return refuseLoad(reason, run);
        }
        const openReferences = repinning
          ? RepinReferenceProblems(registries, run)
          : [];
        if (openReferences.length)
        {
          return refuseLoad(`${REPIN_OPEN_REFERENCES}: ${openReferences.join('; ')}`, run);
        }
        // Ids all still resolve: the run survives the content patch.
        if (contentChanged)
        {
          note(run, {
            kind: 'overwrite',
            site: 'save.js:loadRun',
            field: 'contentVersion',
            was: run.contentVersion,
            now: registries.contentVersion,
            why: 'the content changed under this run and every id it holds still resolves, '
              + 'so it was re-stamped rather than archived',
          });
          run.contentVersion = registries.contentVersion;
        }
      }
      // A run saved before equipment existed has no loadout. Give it the bare
      // starting one and re-stamp, rather than throwing away someone's climb.
      if (!run.loadout) {
        run.loadout = createLoadout(registries, run.class);
        // ONE OF THE THREE UNGATED HEALS. tests/engine.test.js 28 deletes
        // `loadout` from a CURRENT-schema run and requires exactly this, and it
        // is right to: throwing away a climb over a missing field is worse. The
        // defect was never the heal, it was that nothing downstream could tell
        // this had happened.
        note(run, {
          kind: 'heal',
          site: 'save.js:loadRun',
          field: 'loadout',
          was: undefined,
          now: { sets: run.loadout.sets },
          why: `absent in the save: refilled with the class starting loadout for '${run.class}' — whatever this player was wearing is not recoverable from this file`,
        });
      }
      // A slot row that arrived after this save was written (phase 3b: head,
      // hands, feet) has no cells in it. Give each its empty cells, as a fresh
      // run has them, and say so — a position the Armoury cannot draw is a
      // piece the player could never equip.
      // The active-combat snapshot carries its own loadout (the fight's
      // authority, SPEC §13.3) and is healed the same way, in the same row.
      const slotsAdded = healMissingSlotCells(registries, run.loadout);
      const snapshotSlotsAdded = run.combatEntered && run.combatEntered.snapshot
        ? healMissingSlotCells(registries, run.combatEntered.snapshot.loadout) : [];
      if (slotsAdded.length || snapshotSlotsAdded.length) {
        note(run, {
          kind: 'heal',
          site: 'save.js:loadRun',
          field: 'loadout.sets',
          was: undefined,
          now: { slots: slotsAdded, snapshotSlots: snapshotSlotsAdded },
          why: `the slot table gained ${[...new Set([...slotsAdded, ...snapshotSlotsAdded])].join(', ')} after this save was written; each has its empty cells now, as a fresh run does${snapshotSlotsAdded.length ? ' — in the saved fight\'s loadout too' : ''}`,
        });
      }
      // The skill threshold's standing upgrade is retired (SPEC §13.4o card
      // ranks): the load door no longer asks it, and the upgrades it already
      // wrote stay as the save holds them.
      const armamentLocationChanges = normalizeArmamentLocations(registries, run.loadout);
      if (armamentLocationChanges.length) {
        note(run, {
          kind: 'overwrite',
          site: 'save.js:loadRun',
          field: 'loadout.armamentLocations',
          was: armamentLocationChanges,
          now: { sets: run.loadout.sets, storage: run.loadout.storage },
          why: 'the shared Inventory contract keeps each owned armament in one hand location or in Inventory, never both',
        });
      }
      // One migration door for HP, Mana, Stamina, Energy and Draw. A run that
      // already owns a rules snapshot is only validated; a legacy run resolves
      // the current host rules and preserves existing HP/Mana deficits.
      try {
        // Recover legacy per-copy equipment upgrade intent before stampDeck
        // clears redundant flags and before an active-combat snapshot is
        // rebound. The snapshot restamp must consume the promoted tier; doing
        // this afterward would leave the resumed piles at tier zero.
        // THE BIRTH QUOTA, RECOVERED FOR A RUN SAVED BEFORE IT EXISTED. A
        // legacy save has no `equipmentAttackSlotCount`, and every reader that
        // falls back to counting a deck only ever did so into a LOCAL — the run
        // stayed undefined, so createCombat carried undefined onto the
        // synthetic run and the first mid-fight swap replanned from the current
        // loadout. Content that lowered strikeBias since the save then threw on
        // a slot the replan had dropped.
        //
        // The run's own deck IS the record of what it was born with, and this
        // is the migration door, so the number is recovered ONCE here rather
        // than re-derived at each combat — a second derivation is what four
        // earlier rounds were about. Runs saved with the field keep theirs.
        if (!Number.isFinite(run.equipmentAttackSlotCount) && Array.isArray(run.deck)) {
          const recovered = run.deck.filter((card) => card && card.equipmentRole === 'attack').length;
          run.equipmentAttackSlotCount = recovered;
          note(run, {
            kind: 'heal',
            site: 'save.js:recoverEquipmentAttackSlotCount',
            field: 'equipmentAttackSlotCount',
            was: undefined,
            now: recovered,
            why: 'run saved before the birth attack quota was recorded; its own deck is the record of what it was born with',
          });
        }
        // A POOL-BUILT DECK IS HELD TO ITS OWN RULE, NOT THE COMPOSED ONE.
        // Sealed and Draft (Custom Climb) deal the starting deck from a pool
        // after createRunState composed one from the equipment. Before main.js
        // newRun wrote the dealt deck's own quota (and `poolDeckRule`), the
        // save kept the composed deck's, naming attack slots the deck never
        // held, and the full restamp below refused every such save ("attack
        // instance count 0 does not match authored N"). This one-time heal is
        // for exactly those saves — a pool run with no `poolDeckRule` and no
        // retired slot — and replaces a quota ABOVE what the deck holds with
        // the dealt count. A run that carries the marker is held to its quota
        // like any other, so a lost attack card is refused, not healed; a gap
        // or an excess is refused either way; a Standard run is not touched.
        // Only an ABSENT marker is a pre-fix save. A present marker must be
        // the one rule this build knows, on a pool run; anything else (a
        // future rule, a string, null, a marker on a Standard run) is refused
        // by name, never migrated (Codex review on #1479).
        // A FLAG IS CHECKED AGAINST THE RUN, NEVER TRUSTED (Codex review on
        // #1479). `poolDeck` is a fight's flag: on a saved run it is refused,
        // and a combat snapshot's must agree with the run's own deck mode — a
        // Standard fight claiming the pool rule would have its equipment cards
        // swept, a pool fight denying it would be dealt them. Absent on a pool
        // fight is a pre-fix snapshot; the migration below writes it.
        if (Object.hasOwn(run, 'poolDeck')) throw new Error('poolDeck is a fight\'s flag, not a run field');
        {
          const fight = run.combatEntered && run.combatEntered.snapshot;
          if (fight && Object.hasOwn(fight, 'poolDeck') && (fight.poolDeck !== true || !isPoolDeckMode(run))) {
            throw new Error(`combat snapshot poolDeck ${JSON.stringify(fight.poolDeck)} disagrees with the run's '${run.custom?.deckMode || 'standard'}' deck`);
          }
        }
        if (Object.hasOwn(run, 'poolDeckRule')) {
          if (run.poolDeckRule !== POOL_DECK_RULE) throw new Error(`poolDeckRule ${JSON.stringify(run.poolDeckRule)} is not a dealt-deck rule this build knows (${POOL_DECK_RULE})`);
          if (!isPoolDeckMode(run)) throw new Error(`poolDeckRule is set on a '${run.custom?.deckMode || 'standard'}' run; only a Sealed or Draft run carries it`);
        }
        // The heal is a schema migration: only a save written before schema
        // 20 can lack the marker. A schema-20 Sealed/Draft save without it
        // was not written by newRun, so it is refused by name.
        if (isPoolDeckMode(run) && !Object.hasOwn(run, 'poolDeckRule') && (run.migratedFromRunSchemaVersion === undefined || run.migratedFromRunSchemaVersion >= 20)) {
          throw new Error(`a schema-${run.migratedFromRunSchemaVersion ?? RUN_SCHEMA_VERSION} ${run.custom.deckMode} run is missing poolDeckRule`);
        }
        if (isPoolDeckMode(run) && !Object.hasOwn(run, 'poolDeckRule')) {
          const legacy = !(run.removedAttackSlotIds || []).length;
          const healQuota = (holder, cards) => {
            const dealt = dealtAttackSlotCount(cards);
            if (!Number.isInteger(holder.equipmentAttackSlotCount) || holder.equipmentAttackSlotCount <= dealt) return null;
            const was = holder.equipmentAttackSlotCount;
            holder.equipmentAttackSlotCount = dealt;
            return was;
          };
          const was = legacy ? healQuota(run, [...(run.deck || []), ...(run.sideboard || [])]) : null;
          const snapshot = run.combatEntered && run.combatEntered.snapshot;
          const snapshotWas = legacy && snapshot && snapshot.piles && !(snapshot.removedAttackSlotIds || []).length
            ? healQuota(snapshot, COMBAT_SNAPSHOT_PILE_ORDER.flatMap((pile) => snapshot.piles[pile] || []))
            : null;
          run.poolDeckRule = POOL_DECK_RULE;
          note(run, {
            kind: 'heal',
            site: 'save.js:dealtAttackSlotCount',
            field: 'equipmentAttackSlotCount',
            was: { run: was, snapshot: snapshotWas, poolDeckRule: undefined },
            now: { run: run.equipmentAttackSlotCount, snapshot: snapshot ? snapshot.equipmentAttackSlotCount ?? null : null, poolDeckRule: POOL_DECK_RULE },
            why: `a ${run.custom.deckMode} deck saved before the dealt-deck rule: its birth attack quota is the slots it was dealt, and it is marked as held to that rule from now on`,
          });
        }
        const smithingReceipt = initializeRunSmithing(registries, run);
        const hydratedRunProfiles = hydrateMissingEquipmentProfiles(registries, run.equipmentProfileRuleSnapshot);
        const hydratedCombatProfiles = hydrateMissingEquipmentProfiles(registries, run.combatEntered?.snapshot?.equipmentProfileRuleSnapshot);
        if (hydratedRunProfiles.length || hydratedCombatProfiles.length) {
          note(run, {
            kind: 'heal',
            site: 'save.js:hydrateMissingEquipmentProfiles',
            field: 'equipmentProfileRuleSnapshot.profiles',
            was: { runMissing: hydratedRunProfiles, combatMissing: hydratedCombatProfiles },
            now: { runProfiles: Object.keys(run.equipmentProfileRuleSnapshot?.profiles || {}), combatProfiles: Object.keys(run.combatEntered?.snapshot?.equipmentProfileRuleSnapshot?.profiles || {}) },
            why: 'new authored equipment profiles were added after this run was saved; existing saved profile rows remain authoritative',
          });
        }
        migrateCombatSnapshotWeaponCards(registries, run);
        migrateAbilityGrades(registries,run);
        // A re-pinned run that dropped its derived rules rebuilds them as a new run's are.
        const derivedStatOptions = repinning && !run.derivedStatRuleSnapshot
          ? gameProfileStatOptions(run, {}, run.class)
          : {};
        initializeRunDerivedStats(run, registries, {
          derivedStatOptions,
          preserveDeficits: true,
        });
        // Every load crosses the same deterministic composition door. This is
        // also the one-time migration for legacy role-only attack instances:
        // deck order binds them to attack:0..N-1; no instance is appended.
        // A pool-built deck (Sealed, Draft) is not dealt the equipment's lent
        // cards here either (loadout.js reconcileGrantedCards), so a reload
        // restores it exactly (SPEC §9 M2).
        stampDeck(registries, run, undefined, {
          adoptEquipmentBonuses: false,
          reconcileEquipmentPools: false,
        });
        if (smithingReceipt.initialized || smithingReceipt.promotedArmaments.length) {
          note(run, {
            kind: 'heal',
            site: 'smithing.js:initializeRunSmithing',
            field: 'smithingStones/itemUpgradeLevels/smithingRewardClaims',
            was: undefined,
            now: {
              smithingStones: run.smithingStones,
              itemUpgradeLevels: run.itemUpgradeLevels,
              smithingRewardClaims: run.smithingRewardClaims,
            },
            why: smithingReceipt.promotedArmaments.length
              ? 'legacy equipment-card upgrade intent was promoted once to its source armament'
              : 'pre-Smithing save received an empty purse, level map, and reward-claim ledger',
          });
        }
        initializeRunFlaskCharges(run, registries);
        // Plan phase 3a: the heals above (a missing loadout given the bare
        // one, the deck re-stamped) wrote the fields the projection is drawn
        // from, so it is drawn again here — the run that leaves the door
        // carries a projection that is true NOW, not one that waits for the
        // next save to catch up. The heals were noted where they fired; the
        // projection following them is not a second event.
        syncZones(run);
        delete run.migratedFromRunSchemaVersion;
      } catch (e) {
        const reason = e && e.message ? e.message : 'invalid derived-stat snapshot';
        return refuseLoad(reason, run);
      }
      // The door closes. Everything after this — a whole climb of stampDeck
      // calls — records nothing, by design.
      closeLedger(run);
      const ledger = readLedger(run, { currentSchemaVersion: RUN_SCHEMA_VERSION });
      runStatusRecord = {
        state: ledger && ledger.healed ? 'healed' : 'ok',
        reason: ledger && ledger.healed
          ? `${ledger.healed} field(s) the save did not carry were filled in at the load door`
          : null,
        ledger,
        archiveId: null,
      };
      // A run that LOADS is a player too, and this is the edge Bjorn could not
      // reach: everyone who started a climb on a build before this one has runs
      // and no profile. Waiting for their next autosave would leave Settings →
      // Profile lying to them for as long as they stood on the map, so the
      // profile appears the moment their run does. Failed loads return above and
      // create nothing — an archived corrupt save is not a player arriving.
      ensureProfile();
      return run;
    },

    hasRun(slot = 1) {
      return storage.getItem(runKey(slot)) != null;
    },

    clearRun(slot = 1) {
      storage.removeItem(runKey(slot));
      collectProfileCopies();
    },

    /**
     * slotSummary(slot?) → a cheap descriptor for the slot picker (no content
     * validation), or null if empty/corrupt. Full validation happens on loadRun.
     */
    slotSummary(slot = 1) {
      const json = storage.getItem(runKey(slot));
      if (!json) return null;
      try {
        const r = JSON.parse(json);
        return {
          slot,
          class: r.class,
          actNumber: r.actNumber,
          floor: r.floor,
          seedString: r.seedString,
          hp: r.hp,
          maxHp: r.maxHp,
          customization: r.customization,
          savedAt: typeof r.savedAt === 'string' ? r.savedAt : null,
          // Written by a NEWER build: loadRun refuses it and keeps the bytes
          // (state 'newer'), so the picker must say so rather than offer it
          // as a climb that Continue can open.
          newer: newerSchema(r) || NewerFeatureModelVersion(r, featureCatalog) !== null,
        };
      } catch (e) {
        return null;
      }
    },

    /** listSlots() → [{ slot, summary|null }] for every slot. */
    listSlots() {
      const out = [];
      for (let s = 1; s <= SLOTS; s++) out.push({ slot: s, summary: this.slotSummary(s) });
      return out;
    },

    // ---- meta: the durable profile (SPEC §3.12, #67) ------------------------
    /**
     * loadMeta() → meta. ALWAYS returns a usable object so every caller that
     * reads `.settings` keeps working — but when the profile could not be read
     * it returns an empty one AND leaves a named state in profileStatus(),
     * having first archived the bytes and quarantined writes. It never hands
     * back a fresh profile as though nothing happened (property 3).
     */
    loadMeta() {
      const primary = readMetaFrom(META_KEY);

      if (primary.empty) {
        profileState.status = { ok: true, state: 'empty', reason: null, archiveId: null, recoveredFrom: null };
        profileState.quarantined = false;
        return freshMeta();
      }

      if (!primary.error) {
        profileState.status = {
          ok: true,
          state: primary.migratedFrom !== undefined ? 'migrated' : 'ok',
          reason: primary.migratedFrom !== undefined ? `migrated from schemaVersion ${primary.migratedFrom}` : null,
          archiveId: null,
          recoveredFrom: null,
        };
        profileState.quarantined = false;
        return primary.meta;
      }

      // A profile written by a NEWER build: refuse AND PRESERVE. Nothing is
      // archived and nothing is moved — the bytes stay exactly where the newer
      // build left them, and quarantine stops this build from overwriting them
      // (Marina's kept clause: opening an old build must not cost the player
      // everything).
      if (primary.kind === 'newer') {
        profileState.status = { ok: false, state: 'newer', reason: primary.error, archiveId: null, recoveredFrom: null };
        profileState.quarantined = true;
        return freshMeta();
      }

      // Corrupt, or older-with-no-migration: archive the bytes (keyed), then
      // try the last-known-good mirror before giving up on the player.
      const archiveId = archiveMeta(primary.json, primary.error);
      const backup = readMetaFrom(META_BACKUP_KEY);
      if (!backup.empty && !backup.error) {
        // Recovered. Put the good bytes back in the primary so the next
        // ordinary write has something true to build on, and say so.
        if (!readOnlyProfile) storage.setItem(META_KEY, backup.json);
        profileState.status = { ok: true, state: 'recovered', reason: primary.error, archiveId, recoveredFrom: META_BACKUP_KEY };
        profileState.quarantined = false;
        return backup.meta;
      }

      // Nothing left to recover from: named, visible, and writes are frozen so
      // the evidence survives (property 4).
      profileState.status = { ok: false, state: primary.kind === 'older' ? 'older' : 'corrupt', reason: primary.error, archiveId, recoveredFrom: null };
      profileState.quarantined = true;
      return freshMeta();
    },

    /**
     * profileStatus() → { ok, state, reason, archiveId, recoveredFrom }.
     * state: 'ok' | 'empty' | 'migrated' | 'recovered' | 'corrupt' | 'older' |
     * 'newer'. This is the named state property 3 requires; the UI speaks it.
     */
    profileStatus() {
      return { ...profileState.status, quarantined: profileState.quarantined };
    },

    /**
     * runStatus() → { state, reason, ledger, archiveId } for the LAST loadRun on
     * this manager. The run-side twin of profileStatus(), and the same promise:
     * what the door did to a save is a named, visible state, not something a
     * caller has to diff two objects to discover.
     *
     * state: 'none'     — nothing has been loaded (or the slot was empty)
     *        'ok'       — the save carried everything; nothing was filled in
     *        'healed'   — one or more ABSENT fields were filled in, and
     *                     `ledger.entries` says which, from where, with what
     *        'archived' — refused; the bytes were set aside, reason named
     *        'newer'    — refused; a newer build wrote it, so the bytes stay
     *                     in the slot untouched and nothing is archived
     *
     * `ledger.healedOnCurrentSchema` is the number this house is watching: a
     * heal on a save written by THIS schema version is not a migration, it is a
     * save that lost a field on a build that should never have written it
     * missing. Today that only happens when a test plants it. The day it
     * happens for real, the parked refuse-vs-heal call wakes up — the wake
     * condition is asserted in tools/runcreation.mjs, not left in prose.
     *
     * A ledger is a WITNESS, not persisted state: it lives non-enumerably on
     * the run object, so no save byte changes and no schema version moves.
     */
    runStatus() {
      return { ...runStatusRecord };
    },

    /**
     * saveMeta(meta) → { ok, reason? }. Refuses while quarantined: the original
     * bytes are the evidence of the failure and the player's only copy, and one
     * ordinary settings write used to destroy them silently.
     */
    saveMeta(meta, { knowledgeRecovery = null } = {}) {
      if (profileState.quarantined) {
        return { ok: false, reason: `profile is quarantined (${profileState.status.state}); refusing to overwrite the original bytes` };
      }
      const current = this.loadMeta();
      if (profileState.quarantined) return { ok: false, reason: 'profile is quarantined; refusing a stale write' };
      if (knowledgeRecovery && enemyKnowledgeProblems(knowledgeRecovery).length) return { ok: false, reason: 'Enemy knowledge recovery requires a valid retained ledger' };
      const foundation = knowledgeRecovery ? mergeEnemyKnowledge(current.enemyKnowledge || emptyEnemyKnowledge(), knowledgeRecovery) : current.enemyKnowledge || emptyEnemyKnowledge();
      const knowledge = mergeEnemyKnowledge(meta.enemyKnowledge || emptyEnemyKnowledge(), foundation);
      return saveMetaInternal({ ...meta, enemyKnowledge: knowledge });
    },
    /** Append a run result (victory, floor, seed, class, …), capped at 20. */
    recordResult(result) {
      const meta = this.loadMeta();
      meta.results = meta.results || [];
      meta.results.push(result);
      if (meta.results.length > HISTORY_LIMIT) {
        meta.results.splice(0, meta.results.length - HISTORY_LIMIT);
      }
      this.saveMeta(meta);
      return meta;
    },

    // ---- the handle on the drawer (property 5) ------------------------------
    /**
     * listArchives() → [{ id, kind, slot, reason, at, bytes }] newest last.
     * Descriptors only — the saved bytes stay out of the list so a UI can show
     * "something was set aside, here is when and why" cheaply.
     */
    listArchives() {
      return readArchiveIndex().entries.map((e) => ({
        id: e.id,
        kind: e.kind,
        slot: e.slot,
        reason: e.reason,
        at: e.at,
        bytes: typeof e.save === 'string' ? e.save.length : 0,
      }));
    },

    /**
     * drawerNotices() → [{ at, kind, id, key, was }] — things the drawer had to
     * do to itself, so the calm screen can say them out loud. Today the only
     * notice is 'profile-salvaged'. An empty list is the normal state.
     */
    drawerNotices() {
      return (readArchiveIndex().notices || []).slice();
    },

    /**
     * salvagedProfileKeys() → storage keys holding profiles moved out of the
     * drawer. Nothing here was deleted; it was set further aside.
     */
    salvagedProfileKeys() {
      return (readArchiveIndex().notices || [])
        .filter((n) => n.kind === 'profile-salvaged')
        .map((n) => n.key);
    },

    /** getArchive(id) → the full entry (including `save`), or null. */
    getArchive(id) {
      return readArchiveIndex().entries.find((e) => e.id === id) || null;
    },

    /**
     * exportArchive(id) → a string a player can save to a file, or null.
     * The export is generated FROM the archive, never separately maintained.
     */
    exportArchive(id) {
      const entry = this.getArchive(id);
      if (!entry) return null;
      // A run archived or repacked as a profile REFERENCE must leave the device with the profile inline.
      const out = entry.kind === 'run' && typeof entry.save === 'string' ? { ...entry, save: inlineRunJson(entry.save, storage) } : entry;
      return JSON.stringify({ exportedAt: new Date().toISOString(), game: 'Ashen Spire', archive: out }, null, 2);
    },

    /**
     * restoreProfile(id) → { ok, reason? }. Puts an archived profile back as
     * the live one. Restoring may legitimately fail (the bytes were archived
     * because they were bad) and it says so plainly instead of pretending.
     */
    restoreProfile(id) {
      const entry = this.getArchive(id);
      if (!entry) return { ok: false, reason: `no archive with id '${id}'` };
      if (entry.kind !== 'meta') return { ok: false, reason: `archive '${id}' is a ${entry.kind}, not a profile` };
      let meta;
      try {
        meta = parseMeta(entry.save);
      } catch (e) {
        return { ok: false, reason: `that archive still cannot be read: ${e && e.message ? e.message : 'corrupt'}` };
      }
      // Restoring REPLACES the live profile, so it goes through the one path
      // that archives what it overwrites (below). Before this, restore was the
      // path the rule did not cover: the outgoing profile was destroyed while
      // the dialog promised it would be "set aside here in its place".
      const res = replacePrimaryWith(meta, `set aside when you restored ${id}`);
      if (!res.ok) return res;
      profileState.status = { ok: true, state: 'ok', reason: `restored from archive ${id}`, archiveId: id, recoveredFrom: id };
      return { ok: true, archiveId: res.archiveId };
    },

    /**
     * startNewProfile() → { ok, archiveId }. The player's explicit consent to
     * leave the old profile behind, and the only way out of quarantine that
     * writes.
     *
     * THE INVARIANT (Vira's gate, D1): **no path may replace the primary
     * without the old bytes being recoverable afterwards.** This used to be
     * true only for `corrupt` — because that state had archived on the way in —
     * and false for every state that had not: `newer` deliberately archives
     * nothing, so consenting here destroyed a perfectly good 2000-run profile
     * with no copy anywhere. The archive now happens HERE, where the
     * replacement happens, so it holds for every state rather than for the one
     * that happened to be tested. Content de-duplication keeps the corrupt path
     * from writing a second copy of what it already archived.
     */
    startNewProfile() {
      const res = replacePrimaryWith(freshMeta(), 'kept when you started a new profile');
      // 'ok', NOT 'empty' — and this is the same defect as M7 wearing another
      // hat. This path WRITES a fresh profile (replacePrimaryWith → META_KEY),
      // so 'empty' told the calm screen there was no profile while one sat in
      // storage, and it printed "No profile yet — one is created when you finish
      // your first run" at a player who had just made one. 'empty' means NO
      // BYTES, and after this call there are bytes.
      profileState.status = { ok: true, state: 'ok', reason: 'player started a new profile', archiveId: res.archiveId, recoveredFrom: null };
      return res;
    },

    /**
     * exportProfile() → a string a player can save to a file, or null when
     * there is no profile at all.
     *
     * Reads the LIVE primary, which is what the `newer` state needs: those
     * bytes are fine, they are just from the future, so nothing was archived
     * and there is no archive to export. Before this existed the UI fell back
     * to "the most recent archive", which in that state is somebody else's —
     * it offered an unrelated old run under the words "save a copy of your
     * profile" (Vira's gate, D2).
     */
    exportProfile() {
      const json = storage.getItem(META_KEY);
      if (!json) return null;
      return JSON.stringify({
        exportedAt: new Date().toISOString(),
        game: 'Ashen Spire',
        note: 'This is your profile exactly as it was stored.',
        state: profileState.status.state,
        profile: json,
      }, null, 2);
    },
  };
}

/** Plain in-memory storage stub (tests, or environments without localStorage). */
export function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}
