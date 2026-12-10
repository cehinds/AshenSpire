import { CORE2_ACTION_RULES_VERSIONS } from './core2ActionPolicy.js';
import { TriangleRules } from './stanceTriangle.js';
import { validateFixCoreRules, normalizeFixCoreRules } from './fixCoreMechanics.js';
import { enemySpPaymentValid } from './core2ActionPolicy.js';
import { EnemyBurdenProblems as enemyBurdenProblems } from './enemyBurdenRules.js';
import { ValidateZoneEffect as validateZoneEffect } from './cardZoneRules.js';
import { validateGameProfileSnapshot, projectGameCard } from './gameProfile.js';
import { combatExpansionRulesProblems } from './combatExpansionRules.js';
import { retiredAttackSlots } from './cardRemoval.js';
import { handRulesProblems } from './handRules.js';
import { upgradeStepsProblems } from './cardUpgrade.js';
import { combatRatingProblems, ratingIds } from './combatRatings.js';
import { combatIntentRulesProblems, combatMatchupRulesProblems, combatCounterProblems, combatTraitGuardProblems, stackCountProblems } from './combatTacticsRules.js';
import { statusControlProblems } from './combatStatusState.js';
import { combatEnemyKnowledgeProblems } from './enemyKnowledgeCombat.js';
import { combatReactionProblems, combatRangeProblems } from './combatReactionState.js';
import { perceptionProblems, PerceptionEnabled } from './perception.js';
// src/model/combatSnapshot.js — versioned, DOM-free exact-combat save shape.
//
// The snapshot is persisted inside run.combatEntered.snapshot. This module
// owns what that data means and how it is validated; engine/combat.js owns the
// runtime methods detached for storage and reattached after loading.

import { itemRefIdentity, itemUpgradeTiers } from './itemUpgrades.js';
import { skillsProblems, MAX_SKILL_BONUS } from './skills.js';
import { coreTagsProblems } from './classTree.js';
import { restoreDerivedStatRuleSnapshot, storedStatRowProblems } from './derivedStats.js';

export const COMBAT_SNAPSHOT_VERSION = 1;

/**
 * Owner 2026-11-01: "All the evade stance cards were acting as defend cards so just migrate them all as defend cards".
 * There is no Evade stance. A saved combatStance or concurrentStances row with maneuver 'evade' loads as Defend; a
 * hybrid (counterStance: true) loads as Counter, which carries the same offensive rating and Counter behaviour. The
 * retired counterStance flag is dropped. Mutates the snapshot in memory; returns true when anything changed.
 */
export function bringStancesForward(snapshot) {
  let changed = false;
  // A hybrid saved before the counterStance flag (2026-10-14) has no flag; its armed combatCounter is the detectable mark.
  let armedCounter = false;
  const row = (stance) => {
    if (!record(stance)) return;
    if (stance.maneuver === 'evade') { stance.maneuver = stance.counterStance === true || armedCounter ? 'counter' : 'defend'; changed = true; }
    if ('counterStance' in stance) { delete stance.counterStance; changed = true; }
  };
  for (const entity of [snapshot?.player, ...(Array.isArray(snapshot?.enemies) ? snapshot.enemies : [])]) {
    if (!record(entity)) continue;
    armedCounter = record(entity.combatCounter);
    row(entity.combatStance);
    if (Array.isArray(entity.concurrentStances)) entity.concurrentStances.forEach(row);
  }
  return changed;
}

const PHASES = Object.freeze(['player', 'enemy', 'ended']);
const RESULTS = Object.freeze([null, 'victory', 'defeat']);
const SNAPSHOT_PILES = Object.freeze(['draw', 'hand', 'discard', 'exhaust']);

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

function arrayRows(value, path, problems, { optional = false } = {}) {
  if (Array.isArray(value)) return value;
  if (!optional || value != null) problems.push(`${path} must be an array`);
  return [];
}

function playerReferenceFields(player, problems, checkId = () => {}) {
  for (const [index, id] of arrayRows(player?.relicIds, 'player.relicIds', problems, { optional: true }).entries()) {
    const path = `player.relicIds[${index}]`;
    if (!nonEmptyString(id)) problems.push(`${path} must be a non-empty string`);
    else checkId('relics', id, path);
  }
  for (const [index, flask] of arrayRows(player?.flasks, 'player.flasks', problems, { optional: true }).entries()) {
    const path = `player.flasks[${index}]`;
    if (!record(flask)) problems.push(`${path} must be an object`);
    else if (!nonEmptyString(flask.flaskId)) problems.push(`${path}.flaskId must be a non-empty string`);
    else checkId('flasks', flask.flaskId, `${path}.flaskId`);
  }
}

const CONCURRENT_MANEUVERS = Object.freeze([
  'attack',
  'smash',
  'defend',
  'sweep',
  'counter',
  'casting',
  'prepared',
  'neutral',
]);

function entityProblems(entity, path, { player = false, stances = [] } = {}) {
  const problems = [];
  if (!record(entity)) return [`${path} must be an object`];
  for (const key of ['intent', 'pendingMove']) {
    if (entity[key] != null && !record(entity[key])) problems.push(`${path}.${key} must be an object or null`);
  }
  if (player) playerReferenceFields(entity, problems);
  if (entity.pendingMove?.spPayment !== undefined && !enemySpPaymentValid(entity.pendingMove.spPayment)) problems.push(`${path}.pendingMove.spPayment must be a valid committed SP payment`);
  if (entity.reactionsEnabled !== undefined && typeof entity.reactionsEnabled !== 'boolean') problems.push(`${path}.reactionsEnabled must be boolean`);
  if (entity.combatCounter !== undefined) problems.push(...combatCounterProblems(entity.combatCounter, `${path}.combatCounter`));
  if (entity.combatTraitGuard !== undefined) problems.push(...combatTraitGuardProblems(entity.combatTraitGuard, `${path}.combatTraitGuard`));
  problems.push(...stackCountProblems(entity, path));
  if (entity.intentRevealed !== undefined && typeof entity.intentRevealed !== 'boolean') problems.push(`${path}.intentRevealed must be boolean`);
  if (entity.intentReads !== undefined && (!record(entity.intentReads) || Object.entries(entity.intentReads).some(([id, value]) => !nonEmptyString(id) || typeof value !== 'boolean'))) problems.push(`${path}.intentReads must map player ids to booleans`);
  if (entity.proposalIntentRevealedUntilByOwner !== undefined && (!record(entity.proposalIntentRevealedUntilByOwner)
    || Object.entries(entity.proposalIntentRevealedUntilByOwner).some(([id, until]) => !nonEmptyString(id) || !Number.isSafeInteger(until) || until < 0)))
    problems.push(`${path}.proposalIntentRevealedUntilByOwner must map player ids to non-negative turn numbers`);
  if (entity.intent?.resolved !== undefined && typeof entity.intent.resolved !== 'boolean') problems.push(`${path}.intent.resolved must be boolean`);
  if (entity.intent?.counterDefensePrimed !== undefined) {
    if (typeof entity.intent.counterDefensePrimed !== 'boolean') problems.push(`${path}.intent.counterDefensePrimed must be boolean`);
    else if (entity.intent.counterDefensePrimed && (!nonEmptyString(entity.intent.moveId) || entity.intent.combatProfile?.maneuver !== 'counter')) problems.push(`${path}.intent.counterDefensePrimed requires the committed Counter move`);
  }
  if (entity.abilityRiders !== undefined) {
    const state = entity.abilityRiders;
    if (!record(state)) problems.push(`${path}.abilityRiders must be an object`);
    else {
      for (const key of ['cardsPlayed', 'manaSpent', 'discarded', 'hpLostSinceTurnStart', 'hpLostThisRound', 'offeringsPaid', 'previousSpell', 'attacksPlayed', 'cardPlaysCombat']) if (state[key] !== undefined && (!Number.isSafeInteger(state[key]) || state[key] < 0)) problems.push(`${path}.abilityRiders.${key} must be a non-negative whole number`);
      if (state.turnStartHpPct !== undefined && (!finite(state.turnStartHpPct) || state.turnStartHpPct < 0 || state.turnStartHpPct > 100)) problems.push(`${path}.abilityRiders.turnStartHpPct must be a percentage`);
      for (const key of ['charges', 'once', 'tagPlays', 'sameCardPlays', 'cardUsesCombat','instanceUsesCombat','typePlays','distinctTagPlays']) if (state[key] !== undefined && !record(state[key])) problems.push(`${path}.abilityRiders.${key} must be an object`);
    }
  }
  for(const key of ['cardUsesCombat','instanceUsesCombat','typePlays']) if(record(entity.abilityRiders?.[key]) && Object.values(entity.abilityRiders[key]).some(v=>!Number.isSafeInteger(v) || v<0)) problems.push(`${path}.abilityRiders.${key} must contain nonnegative counts`);
  if(entity.concurrentStances!==undefined && (!Array.isArray(entity.concurrentStances) || entity.concurrentStances.length>7 || entity.concurrentStances.some(row=>!record(row) || ![...CONCURRENT_MANEUVERS, ...stances].includes(row.maneuver) || !['physical','spell'].includes(row.camp)))) problems.push(`${path}.concurrentStances invalid`);
  if (!nonEmptyString(entity.id)) problems.push(`${path}.id must be a non-empty string`);
  if (entity.kind !== (player ? 'player' : 'enemy')) problems.push(`${path}.kind must be '${player ? 'player' : 'enemy'}'`);
  const defKey = player ? 'classId' : 'enemyId';
  if (!nonEmptyString(entity[defKey])) problems.push(`${path}.${defKey} must be a non-empty string`);
  if (entity.classUnequipped !== undefined && typeof entity.classUnequipped !== 'boolean') problems.push(`${path}.classUnequipped must be a boolean`);
  for (const key of ['hp', 'maxHp', 'block']) {
    if (!finite(entity[key])) problems.push(`${path}.${key} must be finite`);
  }
  if (entity.wardBlock !== undefined && (!Number.isInteger(entity.wardBlock) || entity.wardBlock < 0 || !finite(entity.block) || entity.wardBlock > entity.block)) problems.push(`${path}.wardBlock must be a whole number between 0 and block`);
  if (entity.wardHp !== undefined && (!Number.isSafeInteger(entity.wardHp) || entity.wardHp < 0)) problems.push(`${path}.wardHp must be a whole number of at least 0`);
  for (const key of ['poiseGuard', 'wardGuard']) {
    if (entity[key] !== undefined && (!Number.isInteger(entity[key]) || entity[key] < 0)) problems.push(`${path}.${key} must be a whole number of at least 0`);
  }
  if (finite(entity.maxHp) && entity.maxHp <= 0) problems.push(`${path}.maxHp must be positive`);
  if (finite(entity.hp) && finite(entity.maxHp) && (entity.hp < 0 || entity.hp > entity.maxHp)) {
    problems.push(`${path}.hp must be between 0 and maxHp`);
  }
  problems.push(...enemyBurdenProblems(entity, undefined, path));
  if (!record(entity.statuses)) problems.push(`${path}.statuses must be an object`);
  const precision = entity.statuses?.precision;
  if (precision?.persistentStacks !== undefined && (!Number.isInteger(precision.persistentStacks)
    || precision.persistentStacks < 0 || !Number.isInteger(precision.stacks) || precision.persistentStacks > precision.stacks)) {
    problems.push(`${path}.statuses.precision.persistentStacks must be a whole number between 0 and stacks`);
  }
  if (entity.ratings !== undefined && (!record(entity.ratings) || ['ar', 'dr', 'pr', 'poise', 'ward'].some(id => !Number.isFinite(entity.ratings[id]) || entity.ratings[id] < 0))) problems.push(`${path}.ratings must contain finite non-negative ratings`);
  if (entity.wardMeter !== undefined && (!record(entity.wardMeter) || !Number.isInteger(entity.wardMeter.max) || entity.wardMeter.max <= 0 || !Number.isFinite(entity.wardMeter.value) || entity.wardMeter.value < 0 || entity.wardMeter.value >= entity.wardMeter.max)) problems.push(`${path}.wardMeter is invalid`);
  if (typeof entity.alive !== 'boolean') problems.push(`${path}.alive must be boolean`);
  // An enemy's level-card moves (owner, 2026-11-20) are saved on the instance: each an enemy move with an intent and its own SP.
  if (entity.extraMoves !== undefined && (!record(entity.extraMoves) || Object.values(entity.extraMoves).some(move => !record(move) || typeof move.intent !== 'string' || !Number.isSafeInteger(move.sp) || move.sp < 0))) problems.push(`${path}.extraMoves must map move ids to enemy moves with an intent and SP`);
  // A skill feat's critical-hit rules (SPEC §13.4o): refused by name, never
  // left to throw mid-play or to multiply a blow without bound.
  if (entity.critRules !== undefined && !critRulesOk(entity.critRules)) problems.push(`${path}.critRules must be a list of { tags, base, weights, divisor, cap ≤ 1, multiplier 1–10 }`);
  return problems;
}

function critRulesOk(rules) {
  const num = (v, lo, hi) => v === undefined || (Number.isFinite(v) && v >= lo && v <= hi);
  return Array.isArray(rules) && rules.every((rule) => record(rule)
    && Array.isArray(rule.tags) && rule.tags.length > 0 && rule.tags.every(nonEmptyString)
    && num(rule.base, 0, 1) && num(rule.cap, 0, 1) && num(rule.divisor, 1e-9, Infinity) && num(rule.multiplier, 1, 10)
    && (rule.weights === undefined || (record(rule.weights) && Object.values(rule.weights).every((w) => Number.isFinite(w)))));
}

function cardProblems(card, path) {
  if (!record(card)) return [`${path} must be an object`];
  const problems = [];
  if (!nonEmptyString(card.instanceId)) problems.push(`${path}.instanceId must be a non-empty string`);
  if (!nonEmptyString(card.cardId)) problems.push(`${path}.cardId must be a non-empty string`);
  if (typeof card.upgraded !== 'boolean') problems.push(`${path}.upgraded must be boolean`);
  problems.push(...upgradeStepsProblems(card, path));
  if (card.rank !== undefined && !(Number.isInteger(card.rank) && card.rank >= 1)) problems.push(`${path}.rank must be a whole number of at least 1`);
  if (card.skillBonus !== undefined && !(Number.isInteger(card.skillBonus) && card.skillBonus >= 1 && card.skillBonus <= MAX_SKILL_BONUS)) problems.push(`${path}.skillBonus must be a whole number from 1 to ${MAX_SKILL_BONUS}`);
  if (card.playsEver !== undefined && !(Number.isInteger(card.playsEver) && card.playsEver >= 0)) problems.push(`${path}.playsEver must be a non-negative whole number`);
  return problems;
}

function pendingCardChoiceProblems(choice, piles, problems) {
  if (!record(choice)) {
    problems.push('pendingCardChoice must be an object');
    return;
  }
  if (choice.kind !== 'moveCards') problems.push('pendingCardChoice.kind must be moveCards');
  const validCount = Number.isInteger(choice.count) && choice.count >= 1 && choice.count <= 100;
  if (!validCount) problems.push('pendingCardChoice.count must be an integer from 1 to 100');

  const ids = arrayRows(choice.candidateIds, 'pendingCardChoice.candidateIds', problems);
  if (Array.isArray(choice.candidateIds) && (ids.some(id => !nonEmptyString(id)) || new Set(ids).size !== ids.length
      || (validCount && ids.length < choice.count))) {
    problems.push('pendingCardChoice.candidateIds must contain enough unique card instance ids');
  }

  try { validateZoneEffect(choice.effect); }
  catch (error) {
    problems.push(`pendingCardChoice.effect: ${error.message}`);
    return;
  }
  const { from, look, amount } = choice.effect;
  const pile = piles?.[from];
  if (!Array.isArray(pile)) return; // the pile shape check names the field
  if (validCount && (choice.count > pile.length || (typeof amount === 'number' && choice.count > amount))) {
    problems.push('pendingCardChoice.count exceeds the available selection');
  }
  const eligible = new Set(pile.slice(0, look ?? 100000).filter(record).map(card => card.instanceId));
  if (ids.some(id => !eligible.has(id))) problems.push('pendingCardChoice.candidateIds contains ineligible cards');
}

function cardChoiceProblems(snapshot, problems) {
  const { pendingAbilityDiscard: discard, pendingCardChoice: choice } = snapshot;
  const hasChoice = discard !== undefined || choice !== undefined;
  if (hasChoice) {
    // A legacy null alongside the other pending record is an absent alternative.
    if (discard !== undefined && (discard !== null || !record(choice))) {
      if (!record(discard)) problems.push('pendingAbilityDiscard must be an object');
      else if (!Number.isInteger(discard.count) || discard.count < 1
        || (Array.isArray(snapshot.piles?.hand) && discard.count > snapshot.piles.hand.length)) {
        problems.push('pendingAbilityDiscard.count requires a valid hand count');
      }
    }
    if (choice !== undefined && (choice !== null || !record(discard))) pendingCardChoiceProblems(choice, snapshot.piles, problems);
    if (record(discard) && record(choice)) problems.push('pendingAbilityDiscard and pendingCardChoice cannot both be pending');
    if (!record(snapshot.pendingAbilityPlay)) problems.push('pendingAbilityPlay requires its paid card');
    else problems.push(...cardProblems(snapshot.pendingAbilityPlay.instance, 'pendingAbilityPlay.instance'));
  } else if ((snapshot.abilityQueue !== undefined && !snapshot.pendingReaction) || snapshot.pendingAbilityPlay !== undefined) {
    problems.push('saved ability queue requires a pending choice');
  }
  if (hasChoice || snapshot.abilityQueue !== undefined) {
    for (const [index, action] of arrayRows(snapshot.abilityQueue, 'abilityQueue', problems).entries()) {
      if (!record(action) || !record(action.effect) || !nonEmptyString(action.effect.op)) {
        problems.push(`abilityQueue[${index}] must contain a queued effect`);
      }
    }
  }
}

/** Return field-addressed problems; an empty array means the stored shape is sound. */
export function combatSnapshotProblems(snapshot) {
  if (!record(snapshot)) return ['snapshot must be an object'];
  const problems = [];
  if (snapshot.core2ActionRulesVersion !== undefined && !CORE2_ACTION_RULES_VERSIONS.includes(snapshot.core2ActionRulesVersion)) problems.push(`snapshot.core2ActionRulesVersion must be one of ${CORE2_ACTION_RULES_VERSIONS.join(', ')} when present`);
  if (snapshot.gameProfile !== undefined) {
    try { validateGameProfileSnapshot(snapshot.gameProfile); } catch (error) { problems.push(`gameProfile: ${error.message}`); }
    if (!Number.isInteger(snapshot.gameProfileCommands) || snapshot.gameProfileCommands < 0) problems.push('gameProfileCommands must be a nonnegative integer');
    if (!record(snapshot.gameProfileInterrupts) || Object.values(snapshot.gameProfileInterrupts).some(count => !Number.isInteger(count) || count < 0)) problems.push('gameProfileInterrupts must contain nonnegative counts');
  }
  if (snapshot.version !== COMBAT_SNAPSHOT_VERSION) problems.push(`version must be ${COMBAT_SNAPSHOT_VERSION}`);
  if (snapshot.combatMatchupRules !== undefined) problems.push(...combatMatchupRulesProblems(snapshot.combatMatchupRules));
  if (snapshot.combatIntentRules !== undefined) problems.push(...combatIntentRulesProblems(snapshot.combatIntentRules));
  if (!Number.isInteger(snapshot.turn) || snapshot.turn < 1) problems.push('turn must be a positive integer');
  try { retiredAttackSlots(snapshot.equipmentAttackSlotCount, snapshot.removedAttackSlotIds); } catch (error) { problems.push(error.message); }
  if (snapshot.sideboardedEquipmentCardIds !== undefined && (!Array.isArray(snapshot.sideboardedEquipmentCardIds) || snapshot.sideboardedEquipmentCardIds.some((id) => !nonEmptyString(id)) || new Set(snapshot.sideboardedEquipmentCardIds).size !== snapshot.sideboardedEquipmentCardIds.length)) problems.push('sideboardedEquipmentCardIds must contain unique non-empty instance ids');
  if (snapshot.poolDeck !== undefined && snapshot.poolDeck !== true) problems.push('poolDeck must be true when present');
  if (!PHASES.includes(snapshot.phase)) problems.push(`phase must be one of ${PHASES.join(', ')}`);
  if (!RESULTS.includes(snapshot.result)) problems.push("result must be null, 'victory', or 'defeat'");
  if ((snapshot.phase === 'ended') !== (snapshot.result !== null)) problems.push('phase/result must describe the same ended state');
  for (const key of ['handMax', 'drawPerTurn', 'swapsLeft', 'idCounter']) {
    if (!Number.isInteger(snapshot[key]) || snapshot[key] < 0) problems.push(`${key} must be a non-negative integer`);
  }
  if (snapshot.emitDepth !== 0) problems.push('emitDepth must be 0 at a committed save boundary');
  // Absent on a fight saved before ruleset 7 (its rows read no level); a
  // present one prices every row's level term, so it must be a real level
  // (Codex, #1296).
  if (snapshot.characterLevel !== undefined && (!Number.isInteger(snapshot.characterLevel) || snapshot.characterLevel < 1)) problems.push('characterLevel must be a positive integer when present');
  if (snapshot.handRules !== undefined) problems.push(...handRulesProblems(snapshot.handRules));
  // Play in deck order (SPEC §14.1): absent on an older fight, which shuffles;
  // a present one is the deck's order and the empty-pile return reads it.
  if (snapshot.orderedDraw !== undefined && snapshot.orderedDraw !== null) {
    const order = record(snapshot.orderedDraw) ? snapshot.orderedDraw.order : undefined;
    if (!Array.isArray(order) || order.some((id) => typeof id !== 'string' || !id) || new Set(order).size !== order.length) {
      problems.push('orderedDraw.order must be an array of unique card instance ids');
    }
  }
  if (snapshot.ratingsRules !== undefined) {
    problems.push(...combatRatingProblems(snapshot.ratingsRules));
    // A saved fight's rating rows are what `refreshCombatRatings` prices on
    // restore; a fight carrying rules but no rows would throw there (Codex, #1296).
    const ratings = snapshot.ratingsRules && snapshot.ratingsRules.ratings;
    if (!ratings || typeof ratings !== 'object') problems.push('Combat ratings: missing rating rows');
    else for (const id of ratingIds) problems.push(...storedStatRowProblems(ratings[id], `Combat ratings: ${id}`));
  }
  if (snapshot.breakMeterVersion !== undefined) {
    if (![1, 2].includes(snapshot.breakMeterVersion)) problems.push('breakMeterVersion must be 1 or 2');
    if (snapshot.breakMeterVersion === 1) for (const [path, entity] of [['player', snapshot.player], ...(Array.isArray(snapshot.enemies) ? snapshot.enemies : []).map((entity, i) => [`enemies[${i}]`, entity])]) {
      for (const field of ['wardMeter', 'arcaneExposure', 'wardGuard']) if (entity?.[field] !== undefined) problems.push(`${path}.${field} is retired by breakMeterVersion 1`);
    }
  }
  // The fight's copy of the run's derived-stat rules prices the Poise vessel on
  // restore and is preferred over the run's own, so it is held to the same
  // door the run's is: a truthy but malformed copy (`{}`, a missing row) is
  // refused by name rather than repricing the meter from whatever it lacks.
  // Null or absent stays legal: a fight saved before the field carries none
  // (Codex, #1255).
  if (snapshot.derivedStatRuleSnapshot !== undefined && snapshot.derivedStatRuleSnapshot !== null) {
    // Every rule names a source stat, and the fight's own attributes are the
    // ids a source stat may name — the snapshot carries its answer key.
    const attributeIds = record(snapshot.attributes) ? Object.keys(snapshot.attributes) : [];
    try { restoreDerivedStatRuleSnapshot(snapshot.derivedStatRuleSnapshot, { attributeIds }); }
    catch (error) { problems.push(`derivedStatRuleSnapshot: ${error.message}`); }
  }
  if (snapshot.ratingAttributeScale !== undefined && (!Number.isFinite(snapshot.ratingAttributeScale) || snapshot.ratingAttributeScale <= 0)) problems.push('ratingAttributeScale must be positive');
  if(snapshot.proposalRewards?.byPlayer!==undefined && (!record(snapshot.proposalRewards.byPlayer) || Object.values(snapshot.proposalRewards.byPlayer).some(v=>!Number.isSafeInteger(v) || v<0 || v>1e9)))problems.push('proposalRewards.byPlayer invalid');
  if(snapshot.proposalRewards!==undefined && (!record(snapshot.proposalRewards) || !Number.isSafeInteger(snapshot.proposalRewards.cinders) || snapshot.proposalRewards.cinders<0 || snapshot.proposalRewards.cinders>1e9 || snapshot.proposalRewards.settled!==undefined && typeof snapshot.proposalRewards.settled!=='boolean')) problems.push('proposalRewards invalid');
  if (snapshot.pendingDiscardDraw !== undefined && (!Number.isInteger(snapshot.pendingDiscardDraw) || snapshot.pendingDiscardDraw < 0 || snapshot.pendingDiscardDraw > 99)) problems.push('pendingDiscardDraw must be an integer from 0 to 99');
  cardChoiceProblems(snapshot, problems);
  problems.push(...combatReactionProblems(snapshot), ...combatRangeProblems(snapshot));
  if (typeof snapshot.equipmentChanged !== 'boolean') problems.push('equipmentChanged must be boolean');
  // The skill ledger and receipt (plan phase 4a); absent on a snapshot written
  // before them, refused by name when present and malformed.
  if (snapshot.skills !== undefined) problems.push(...skillsProblems(snapshot.skills));
  if (snapshot.skillFeats !== undefined && (!Array.isArray(snapshot.skillFeats) || snapshot.skillFeats.some(id => !nonEmptyString(id)) || new Set(snapshot.skillFeats).size !== snapshot.skillFeats.length)) problems.push('snapshot.skillFeats must contain unique feat ids');
  if (snapshot.coreTags !== undefined) problems.push(...coreTagsProblems(snapshot.coreTags).map((p) => `snapshot.${p}`));
  // SPEC §14.3: the fight's consumable counts and the companions it mounted;
  // absent on a snapshot written before them, refused by name when malformed.
  if (snapshot.consumables !== undefined) {
    if (!record(snapshot.consumables)) problems.push('consumables must be an object { [consumableId]: count }');
    else for (const [id, n] of Object.entries(snapshot.consumables)) {
      if (!Number.isSafeInteger(n) || n < 1) problems.push(`consumables.${id} must be a whole count of at least 1 (a spent-out entry is deleted)`);
    }
  }
  // SPEC §14.4: the sigil slots, `{ [itemRef]: (sigilId|null)[] }`.
  if (snapshot.sigilSlots !== undefined) {
    const slots = snapshot.sigilSlots;
    if (!slots || typeof slots !== 'object' || Array.isArray(slots)
      || Object.values(slots).some((list) => !Array.isArray(list) || list.some((id) => id !== null && !nonEmptyString(id)))) {
      problems.push('sigilSlots must be an object { [itemRef]: (sigilId|null)[] }');
    }
  }
  // SPEC §15.4: the attuned legendaries, a list of distinct sigil ids.
  if (snapshot.attunedSigils !== undefined) {
    if (!Array.isArray(snapshot.attunedSigils) || snapshot.attunedSigils.some((id) => !nonEmptyString(id)) || new Set(snapshot.attunedSigils).size !== snapshot.attunedSigils.length) {
      problems.push('attunedSigils must be a list of distinct sigil ids');
    }
  }
  if (snapshot.companions !== undefined) {
    if (!Array.isArray(snapshot.companions) || snapshot.companions.some((id) => !nonEmptyString(id)) || new Set(snapshot.companions).size !== snapshot.companions.length) {
      problems.push('companions must be a list of distinct companion ids');
    }
  }
  if (snapshot.skillXp !== undefined) {
    if (!record(snapshot.skillXp)) problems.push('skillXp must be an object keyed by owner');
    else for (const [owner, receipt] of Object.entries(snapshot.skillXp)) {
      if (!record(receipt) || !record(receipt.xp)) { problems.push(`skillXp.${owner} must be { xp, killGroup }`); continue; }
      for (const [skillId, amount] of Object.entries(receipt.xp)) {
        if (!finite(amount) || amount < 0) problems.push(`skillXp.${owner}.xp.${skillId} must be a non-negative number`);
      }
      if (receipt.killGroup !== null && !nonEmptyString(receipt.killGroup)) problems.push(`skillXp.${owner}.killGroup must be null or a skill track id`);
      if (receipt.usedArmaments !== undefined && (!Array.isArray(receipt.usedArmaments)
        || receipt.usedArmaments.some(id => !nonEmptyString(id)) || new Set(receipt.usedArmaments).size !== receipt.usedArmaments.length)) {
        problems.push(`skillXp.${owner}.usedArmaments must be distinct non-empty item ids`);
      }
    }
  }
  if (snapshot.armamentLevels !== undefined) {
    if (!record(snapshot.armamentLevels)) problems.push('armamentLevels must be an object');
    else for (const [pieceId, level] of Object.entries(snapshot.armamentLevels)) {
      if (!nonEmptyString(pieceId) || !Number.isInteger(level) || level < 0) {
        problems.push(`armamentLevels.${pieceId || '<empty>'} must be a non-negative integer`);
      }
    }
  }
  if (snapshot.itemUpgradeLevels !== undefined) {
    if (!record(snapshot.itemUpgradeLevels)) problems.push('itemUpgradeLevels must be an object');
    else for (const [itemRef, level] of Object.entries(snapshot.itemUpgradeLevels)) {
      if (!/^(armament\/[^/]+|armor\/[^/]+\/[^/]+|relic\/[^/]+)$/.test(itemRef)
          || !Number.isInteger(level) || level < 0) {
        problems.push(`itemUpgradeLevels.${itemRef || '<empty>'} must be a namespaced item ref with a non-negative integer tier`);
      }
    }
  }
  if (record(snapshot.armamentLevels) && record(snapshot.itemUpgradeLevels)) {
    for (const [id, level] of Object.entries(snapshot.armamentLevels)) {
      const itemRef = `armament/${id}`;
      if (Object.hasOwn(snapshot.itemUpgradeLevels, itemRef) && snapshot.itemUpgradeLevels[itemRef] !== level) {
        problems.push(`armamentLevels.${id} conflicts with itemUpgradeLevels.${itemRef}`);
      }
    }
  }
  if (!record(snapshot.equipmentPoolDeficits)) problems.push('equipmentPoolDeficits must be an object');
  if (snapshot.loadout !== null && !record(snapshot.loadout)) problems.push('loadout must be an object or null');
  if (snapshot.attributes !== null && !record(snapshot.attributes)) problems.push('attributes must be an object or null');
  if (snapshot.attributeMode != null && !nonEmptyString(snapshot.attributeMode)) problems.push('attributeMode must be a string or null');
  if (!record(snapshot.swapCostRule)) problems.push('swapCostRule must be an object');
  if (!Array.isArray(snapshot.eventLog)) problems.push('eventLog must be an array');
  if (!Array.isArray(snapshot.triggerState)
      || snapshot.triggerState.some((entry) => !Array.isArray(entry) || entry.length !== 2 || !nonEmptyString(entry[0]))) {
    problems.push('triggerState must be an array of [key, value] entries');
  }

  // A triangle fight also holds its own stances (stances.triangle.include) in concurrent rows.
  const stances = TriangleRules(snapshot)?.include || [];
  problems.push(...entityProblems(snapshot.player, 'player', { player: true, stances }));
  if (!Array.isArray(snapshot.enemies)) problems.push('enemies must be an array');
  else snapshot.enemies.forEach((enemy, index) => problems.push(...entityProblems(enemy, `enemies[${index}]`, { stances })));
  if (Array.isArray(snapshot.enemies)) problems.push(...combatEnemyKnowledgeProblems(snapshot.enemyKnowledge, snapshot.enemies, { ownerIds: new Set(['player']) }));
  if (snapshot.enemyKnowledge?.rules?.perception && PerceptionEnabled(snapshot.enemyKnowledge.rules)) problems.push(...perceptionProblems(snapshot.skills?.perception, snapshot.enemyKnowledge.rules.perception));
  if (snapshot.fixCoreRules) { try { validateFixCoreRules(normalizeFixCoreRules(snapshot.fixCoreRules)); } catch(error) { problems.push(error.message); } }
  if (snapshot.combatExpansionVersion !== undefined && ![1, 2].includes(snapshot.combatExpansionVersion)) problems.push('combatExpansionVersion must be 1 or 2');
  if (snapshot.combatExpansionVersion === 2) problems.push(...combatExpansionRulesProblems(snapshot.combatExpansionRules));
  for (const [path, entity] of [['player', snapshot.player], ...(Array.isArray(snapshot.enemies) ? snapshot.enemies : []).map((enemy, i) => [`enemies[${i}]`, enemy])]) {
    problems.push(...statusControlProblems(entity, path, { required: snapshot.combatExpansionVersion === 2, rules: snapshot.combatStatusRules || snapshot.combatExpansionRules?.statuses }));
  }

  const seen = new Set();
  for (const [index, row] of arrayRows(snapshot.hiddenCards, 'hiddenCards', problems, { optional: true }).entries()) {
    const path = `hiddenCards[${index}]`;
    if (!record(row)) {
      problems.push(`${path} must be an object`);
      continue;
    }
    if (!Number.isSafeInteger(row.returnTurn) || !Number.isSafeInteger(snapshot.turn)
      || row.returnTurn < snapshot.turn || row.returnTurn > snapshot.turn + 10) {
      problems.push(`${path}.returnTurn requires a bounded return turn`);
    }
    problems.push(...cardProblems(row.card, `${path}.card`));
    if (record(row.card) && nonEmptyString(row.card.instanceId)) {
      if (seen.has(row.card.instanceId)) problems.push(`${path}.card.instanceId duplicates another hidden card`);
      seen.add(row.card.instanceId);
    }
  }
  if (!record(snapshot.piles)) problems.push('piles must be an object');
  else for (const pile of SNAPSHOT_PILES) {
    for (const [index, card] of arrayRows(snapshot.piles[pile], `piles.${pile}`, problems).entries()) {
      problems.push(...cardProblems(card, `piles.${pile}[${index}]`));
      if (record(card) && nonEmptyString(card.instanceId)) {
        if (seen.has(card.instanceId)) problems.push(`card instance '${card.instanceId}' appears in more than one pile position`);
        seen.add(card.instanceId);
      }
    }
  }
  return problems;
}

/** Throw with a stable field-addressed reason, then return the original value. */
export function assertCombatSnapshot(snapshot) {
  const problems = combatSnapshotProblems(snapshot);
  if (problems.length) throw new Error(`Malformed combat snapshot: ${problems.join('; ')}`);
  return snapshot;
}

/** Validate content references after registries exist at the run load door. */
/** True when some authored piece fits the slot — a slot nothing can fill yet cannot have lost anything. */
function slotCanHoldAnything(slot, equipment) {
  const kinds = Array.isArray(slot.kinds) ? slot.kinds : [];
  if (kinds.includes('armor') && (equipment.armour || []).length) return true;
  return (equipment.armaments || []).some((piece) => kinds.includes(piece.kind));
}

export function combatSnapshotReferenceProblems(snapshot, registries) {
  if (snapshot == null) return [];
  if (!record(snapshot)) return ['snapshot must be an object'];
  const problems = [];
  let gameProfile = null;
  if (snapshot.gameProfile !== undefined) {
    try { gameProfile = validateGameProfileSnapshot(snapshot.gameProfile); }
    catch (error) { problems.push(`gameProfile: ${error.message}`); }
  }
  const has = (registry, id, path) => {
    if (nonEmptyString(id) && !registry.has(id)) problems.push(`${path} '${id}' is unknown`);
  };
  for (const [itemRef, level] of Object.entries(snapshot.itemUpgradeLevels || {})) {
    const identity = itemRefIdentity(itemRef);
    const known = identity?.itemKind === 'armament'
      ? (registries.equipment.armaments || []).some((row) => row.id === identity.itemId)
      : identity?.itemKind === 'armor'
        ? (registries.equipment.armour || []).some((row) => row.classId === identity.classId && row.id === identity.itemId)
        : identity?.itemKind === 'relic' && registries.relics.has(identity.itemId);
    if (!known) problems.push(`itemUpgradeLevels.${itemRef} is unknown`);
    else if (!Number.isInteger(level) || level < 0) problems.push(`itemUpgradeLevels.${itemRef} must be a non-negative integer tier`);
    else if (level > (itemUpgradeTiers(registries, itemRef, snapshot).at(-1) || 0)) problems.push(`itemUpgradeLevels.${itemRef} exceeds its highest authored tier`);
  }
  has(registries.cards, snapshot.pendingCardChoice?.effect?.transformTo, 'pendingCardChoice.effect.transformTo');
  for (const [index, row] of arrayRows(snapshot.hiddenCards, 'hiddenCards', problems, { optional: true }).entries()) {
    const path = `hiddenCards[${index}]`;
    if (!record(row)) problems.push(`${path} must be an object`);
    else if (!record(row.card)) problems.push(`${path}.card must be an object`);
    else has(registries.cards, row.card.cardId, `${path}.card.cardId`);
  }
  has(registries.classes, snapshot.player?.classId, 'player.classId');
  playerReferenceFields(snapshot.player, problems, (kind, id, path) => has(registries[kind], id, path));
  // SPEC §15.4 (rarity at every door): an attuned id is a known LEGENDARY.
  for (const id of Array.isArray(snapshot.attunedSigils) ? snapshot.attunedSigils : []) {
    if (!nonEmptyString(id)) continue;
    if (!registries.sigils || !registries.sigils.has(id)) problems.push(`attunedSigils '${id}' is unknown`);
    else if (registries.sigils.get(id).rarity !== 'legendary') problems.push(`attunedSigils '${id}' is not a legendary sigil`);
  }
  if (snapshot.player?.stanceId != null) has(registries.stances, snapshot.player.stanceId, 'player.stanceId');
  for (const id of Object.keys(snapshot.player?.statuses || {})) has(registries.statuses, id, 'player.statuses');
  const enemies = arrayRows(snapshot.enemies, 'enemies', problems);
  for (const [index, enemy] of enemies.entries()) {
    const path = `enemies[${index}]`;
    if (!record(enemy)) {
      problems.push(`${path} must be an object`);
      continue;
    }
    problems.push(...enemyBurdenProblems(enemy, registries, path));
    has(registries.enemies, enemy.enemyId, `${path}.enemyId`);
    for (const id of Object.keys(enemy.statuses || {})) has(registries.statuses, id, `${path}.statuses`);
  }
  if (snapshot.enemyKnowledge) problems.push(...combatEnemyKnowledgeProblems(snapshot.enemyKnowledge, enemies, {
    enemyIds: new Set(registries.enemies.ids()), ownerIds: new Set(['player']),
  }));
  if (!record(snapshot.piles)) problems.push('piles must be an object');
  else for (const pile of SNAPSHOT_PILES) {
    const path = `piles.${pile}`;
    for (const [index, card] of arrayRows(snapshot.piles[pile], path, problems).entries()) {
      if (!record(card)) {
        problems.push(`${path}[${index}] must be an object`);
        continue;
      }
      if (gameProfile && projectGameCard(gameProfile, card)) continue;
      has(registries.cards, card.cardId, `${path}[${index}].cardId`);
    }
  }
  const loadout = snapshot.loadout;
  if (loadout !== null && !record(loadout)) problems.push('loadout must be an object or null');
  if (record(loadout)) {
    const equipment = registries.equipment || {};
    const slots = equipment.slots || [];
    if (!record(loadout.sets)) problems.push('loadout.sets must be an object');
    if (!record(loadout.active)) problems.push('loadout.active must be an object');
    if (!Array.isArray(loadout.storage)) problems.push('loadout.storage must be an array');

    const armamentById = new Map((equipment.armaments || []).map((piece) => [piece.id, piece]));
    const armourForClass = new Map((equipment.armour || [])
      .filter((piece) => piece.classId === snapshot.player?.classId)
      .map((piece) => [piece.id, piece]));
    const armamentLocations = new Map();
    const locateArmament = (id, path) => {
      const first = armamentLocations.get(id);
      if (first) problems.push(`${path} '${id}' is a duplicate equipped armament/location identity; first appears at ${first}`);
      else armamentLocations.set(id, path);
    };
    const validatePiece = (id, slot, path) => {
      if (id === null) return;
      if (!nonEmptyString(id)) {
        problems.push(`${path} must be null or a non-empty string`);
        return;
      }
      const armourSlot = (slot.kinds || []).includes('armor');
      const piece = armourSlot ? armourForClass.get(id) : armamentById.get(id);
      if (!piece) {
        const type = armourSlot ? `armour for class '${snapshot.player?.classId}'` : 'armament';
        problems.push(`${path} '${id}' is unknown ${type}`);
        return;
      }
      if (!(slot.kinds || []).includes(piece.kind)) {
        problems.push(`${path} '${id}' kind '${piece.kind}' is invalid for slot '${slot.id}'`);
      }
      if (slot.hand && (piece.hand === 'left' || piece.hand === 'right') && piece.hand !== slot.hand) {
        problems.push(`${path} '${id}' hand '${piece.hand}' is invalid for slot hand '${slot.hand}'`);
      }
      if (!armourSlot) locateArmament(id, path);
    };

    for (const slot of slots) {
      const ids = record(loadout.sets) ? loadout.sets[slot.id] : undefined;
      const active = record(loadout.active) ? loadout.active[slot.id] : undefined;
      // A slot the snapshot never knew (the row was authored after the fight
      // was saved — phase 3b's head, hands, feet) is not a malformed
      // reference: it has no cells and no active index at all, AND nothing in
      // the content could ever have been in it — no authored piece fits its
      // kinds. That second clause is what keeps this from excusing a current
      // save that lost a hand: a slot a weapon can fill is held to the shape
      // whether or not the snapshot names it. The load door gives an excused
      // slot its empty cells (model/loadout.js healMissingSlotCells) after
      // this check proves the rest.
      if (ids === undefined && active === undefined && !slotCanHoldAnything(slot, equipment)) continue;
      if (!Array.isArray(ids)) {
        problems.push(`loadout.sets.${slot.id} must be an array`);
      } else {
        const expected = Math.max(1, slot.sets);
        if (ids.length !== expected) problems.push(`loadout.sets.${slot.id} must contain exactly ${expected} positions`);
        ids.forEach((id, index) => validatePiece(id, slot, `loadout.sets.${slot.id}[${index}]`));
      }
      if (!Number.isInteger(active)) {
        problems.push(`loadout.active.${slot.id} must be an integer`);
      } else if (Array.isArray(ids) && (active < 0 || active >= ids.length)) {
        problems.push(`loadout.active.${slot.id} must be in range 0..${Math.max(0, ids.length - 1)}`);
      }
    }
    if (Array.isArray(loadout.storage)) {
      loadout.storage.forEach((id, index) => {
        const path = `loadout.storage[${index}]`;
        if (!nonEmptyString(id)) problems.push(`${path} must be a non-empty armament id`);
        else if (!armamentById.has(id)) problems.push(`${path} '${id}' is unknown armament`);
        else locateArmament(id, path);
      });
    }
    const grant = loadout.creationArmourGrant;
    if (grant != null) {
      if (!record(grant)) {
        problems.push('loadout.creationArmourGrant must be an object or null');
      } else {
        if (!nonEmptyString(grant.classId)) {
          problems.push('loadout.creationArmourGrant.classId must be a non-empty string');
        } else if (grant.classId !== snapshot.player?.classId) {
          problems.push(`loadout.creationArmourGrant.classId '${grant.classId}' does not match player.classId '${snapshot.player?.classId}'`);
        }
        if (!nonEmptyString(grant.id)) {
          problems.push('loadout.creationArmourGrant.id must be a non-empty string');
        } else if (!((equipment.armour || []).some((piece) => piece.classId === grant.classId && piece.id === grant.id))) {
          problems.push(`loadout.creationArmourGrant.id '${grant.id}' is unknown armour for class '${grant.classId}'`);
        }
      }
    }
  }
  return problems;
}

export const COMBAT_SNAPSHOT_PHASES = PHASES;
export const COMBAT_SNAPSHOT_RESULTS = RESULTS;
export const COMBAT_SNAPSHOT_PILES = SNAPSHOT_PILES;
