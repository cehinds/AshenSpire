import { combatExpansionMatchups } from '../content/combatMatchups.js';
import { combatStatusRules } from '../content/combatStatusRules.js';
import { ASHEN_BLIGHT_RULES } from '../content/ashenBlight.js';
import { combatExpansionEquipment } from '../content/combatExpansionEquipment.js';
import { combatExpansionMatchupRulesProblems } from './combatTacticsRules.js';
import { bringRangesForward } from './combatRanges.js';
import { balance } from '../content/balance.js';

const combatRules = balance.combatRules;

const RESIST_CAP = Math.round(combatRules.resistanceCap * 100);

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function createCombatExpansionRuleSnapshot() {
  return structuredClone({ matchups: combatExpansionMatchups, statuses: combatStatusRules,
    ashenBlight: ASHEN_BLIGHT_RULES, equipment: combatExpansionEquipment });
}

// Status rule rows shipped after v2 runs were already saved (Psychic's Confused
// and Earth's Slowed, owner decision 5). Only these are filled in.
const STATUS_RULES_ADDED_SINCE_RELEASE = ['confused', 'slowed'];

/**
 * A save freezes the status rule table it started under, and the check below
 * wants exactly today's rows. The named rows added since are filled in from the
 * shipped table, additively: no carried row is touched, and any other missing
 * row still fails validation. Necrotic Blight is left to
 * bringCombatExpansionRulesForward, which also moves its rider, cleanse and
 * resistance.
 */
export function backfillCombatStatusRuleRows(holder) {
  const rows = holder?.combatExpansionRules?.statuses?.statuses;
  if (!record(rows)) return holder;
  for (const id of STATUS_RULES_ADDED_SINCE_RELEASE) if (!(id in rows)) rows[id] = structuredClone(combatStatusRules.statuses[id]);
  return holder;
}

/**
 * Bring a frozen v2 rules snapshot forward, in memory, by two narrow
 * migrations; the saved file is rewritten only by the next normal save.
 *  - The range rename (owner, 2026-10-12): contact/near/far and the keys named
 *    for them read as melee/reach/ranged (combatRanges.js). Numbers are kept,
 *    so play is identical.
 *  - The one released pre-Necrotic-Blight snapshot, by its signature.
 * Other missing or altered frozen rules still fail validation instead of
 * being silently replaced with today's tuning. Returns true when either ran.
 */
export function bringCombatExpansionRulesForward(value) {
  const ranges = record(value) && bringRangesForward(value);
  return bringNecroticBlightForward(value) || ranges;
}

function bringNecroticBlightForward(value) {
  const rider = value?.matchups?.damageRiders?.necrotic;
  const cleanses = value?.matchups?.cleanseStatuses;
  const statuses = value?.statuses?.statuses;
  const resistance = value?.equipment?.armour?.['herald:ossuary']?.traits?.buildupResistance;
  if (!record(rider) || !Array.isArray(cleanses) || !record(statuses) || !record(resistance)
    || Object.hasOwn(statuses, 'necroticBlight')
    || rider.status !== 'crimsonBlight'
    || cleanses.includes('necroticBlight')
    || resistance.crimsonBlight !== 15
    || resistance.necroticBlight !== undefined) return false;

  rider.status = combatExpansionMatchups.damageRiders.necrotic.status;
  const crimsonIndex = cleanses.indexOf('crimsonBlight');
  cleanses.splice(crimsonIndex < 0 ? cleanses.length : crimsonIndex + 1, 0, 'necroticBlight');
  statuses.necroticBlight = structuredClone(combatStatusRules.statuses.necroticBlight);
  resistance.necroticBlight = combatExpansionEquipment.armour['herald:ossuary'].traits.buildupResistance.necroticBlight;
  return true;
}

/** Carried tuning is data, never executable callbacks or a live-table fallback. */
export function combatExpansionRulesProblems(value, path = 'combatExpansionRules') {
  if (!record(value)) return [`${path} must contain the run's frozen combat rules`];
  const problems = [];
  for (const key of Object.keys(value)) if (!['matchups', 'statuses', 'ashenBlight', 'equipment'].includes(key)) problems.push(`${path}.${key} is unknown`);
  problems.push(...combatExpansionMatchupRulesProblems(value.matchups, `${path}.matchups`));
  const check = (actual, template, at) => {
    if (record(template)) {
      if (!record(actual)) { problems.push(`${at} must be an object`); return; }
      for (const key of Object.keys(actual)) if (!(key in template)) problems.push(`${at}.${key} is unknown`);
      for (const [key, expected] of Object.entries(template)) check(actual[key], expected, `${at}.${key}`);
    } else if (typeof template === 'number') {
      if (!Number.isFinite(actual) || (template >= 0 && actual < 0)) problems.push(`${at} must be finite${template >= 0 ? ' and non-negative' : ''}`);
    } else if (typeof actual !== typeof template || (typeof template === 'string' && actual !== template)) problems.push(`${at} has invalid rule data`);
  };
  check(value.statuses, combatStatusRules, `${path}.statuses`);
  if (value.statuses?.version !== 2) problems.push(`${path}.statuses.version must be 2`);
  for (const [id, row] of Object.entries(value.statuses?.statuses || {})) {
    if (!Number.isSafeInteger(row?.cap) || row.cap < 1 || !Number.isFinite(row.initialThreshold) || row.initialThreshold <= 0
      || !Number.isFinite(row.activeThreshold) || row.activeThreshold <= 0) problems.push(`${path}.statuses.statuses.${id} requires positive thresholds and a whole cap`);
  }
  const recovery = value.statuses?.recovery;
  if ((Number.isFinite(recovery?.maximum) && (recovery.maximum > 100 || (Number.isFinite(recovery.minimum) && recovery.minimum > recovery.maximum)))
    || (Number.isFinite(recovery?.pendingRemoval) && recovery.pendingRemoval > 1)) problems.push(`${path}.statuses.recovery has invalid chance or removal bounds`);
  // The requested severe contract is fixed: a save may not redefine its risk.
  if (!record(value.ashenBlight) || Object.keys(value.ashenBlight).length !== Object.keys(ASHEN_BLIGHT_RULES).length
    || Object.entries(ASHEN_BLIGHT_RULES).some(([key, expected]) => JSON.stringify(value.ashenBlight[key]) !== JSON.stringify(expected))) problems.push(`${path}.ashenBlight must preserve the fixed 25/50/75, 90-percent threshold and 5-percent later-combat contract`);
  if (!record(value.equipment)) problems.push(`${path}.equipment must be an object`);
  else {
    for (const group of Object.keys(value.equipment)) if (!['armour', 'sharedArmour', 'armaments', 'enemies'].includes(group)) problems.push(`${path}.equipment.${group} is unknown`);
    const numberMap = (map, at) => {
      if (!record(map) || Object.entries(map).some(([id, amount]) => !id || !Number.isFinite(amount) || amount < 0)) problems.push(`${at} must contain non-negative numeric traits`);
    };
    for (const group of ['armour', 'sharedArmour', 'armaments', 'enemies']) {
      const rows = value.equipment[group];
      if (!record(rows)) { problems.push(`${path}.equipment.${group} must be an object`); continue; }
      for (const [id, row] of Object.entries(rows)) {
        const at = `${path}.equipment.${group}.${id}`;
        if (!id || !record(row)) { problems.push(`${at} must be an authored equipment projection`); continue; }
        for (const key of Object.keys(row)) if (!['armorClass', 'flat', 'weak', 'resist', 'traits'].includes(key)) problems.push(`${at}.${key} is unknown`);
        if (row.armorClass !== undefined && !['light', 'medium', 'heavy'].includes(row.armorClass)) problems.push(`${at}.armorClass is unsupported`);
        for (const key of ['flat', 'weak', 'resist']) if (row[key] !== undefined) numberMap(row[key], `${at}.${key}`);
        // Elemental resist is a percent (tiers 25 and 50) capped like armour
        // resistances; one row never both resists and is weak to a type.
        if (record(row.resist)) for (const [type, amount] of Object.entries(row.resist)) {
          if (Number.isFinite(amount) && amount > RESIST_CAP) problems.push(`${at}.resist.${type} cannot exceed ${RESIST_CAP}`);
          if (record(row.weak) && row.weak[type] !== undefined) problems.push(`${at}.resist.${type} contradicts its weakness to the same type`);
        }
        if (row.traits !== undefined) {
          if (!record(row.traits)) problems.push(`${at}.traits must be an object`);
          else for (const [name, trait] of Object.entries(row.traits)) {
            if (['buildupResistance', 'recoveryBonus'].includes(name)) numberMap(trait, `${at}.traits.${name}`);
            else if (typeof trait !== 'boolean' && !(Array.isArray(trait) && trait.every(item => typeof item === 'string' && item))) problems.push(`${at}.traits.${name} must be a boolean or list of named traits`);
          }
        }
      }
    }
  }
  return problems;
}
