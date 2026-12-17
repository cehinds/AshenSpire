// src/model/attributes.js — the one reader for creation-stat data.
// No combat or derived-resource behavior belongs here.

// The run door's witness (src/model/healLedger.js). `note` is a no-op unless a
// door is open and never changes a value — this file's behaviour is unchanged.
import { note } from './healLedger.js';
import { MigrationHeir } from './attributeMigrationTargets.js';

const plainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (value) => typeof value === 'string';
const SNAPSHOT_RULE_HOMES = Object.freeze([
  'rules',
  'baseRules',
]);
// Runs whose seats a migration moved on this load; their persisted pools were priced on the old
// seats, so the load door re-derives them. Not persisted: it lives only for this load.
const runsWithMigratedAttributes = new WeakSet();
const PROFILE_SCALING_KEY = 'scalingStat';
const DEFAULT_MERGE_POLICY = 'max';

function tables(source) {
  if (source && source.attributes && typeof source.attributes.all === 'function') {
    return {
      attributes: source.attributes.all(),
      creationModes: source.creationModes.all(),
      attributeRules: source.attributeRules,
      classes: source.classes.all(),
    };
  }
  return {
    attributes: Array.isArray(source && source.attributes) ? source.attributes : [],
    creationModes: Array.isArray(source && source.creationModes) ? source.creationModes : [],
    attributeRules: source && source.attributeRules,
    classes: Array.isArray(source && source.classes) ? source.classes : [],
    // Read only by the retired-name check: a dead attribute id coming back as
    // a derived-stat weight is refused there by name.
    derivedStatRules: source && source.derivedStatRules,
  };
}

/**
 * grantedAttributePoints(run) — points this run holds ON TOP OF its creation
 * allocation.
 *
 * THE CREATION RULES ARE ABOUT CREATION, AND THIS IS THE LINE THAT SAYS SO.
 * `standard` is `fixedTotal` at 55 with every cell in 10..15 — rules about the
 * five minutes at the character screen, enforced at the LOAD DOOR, where they
 * were the only rules that had ever applied because nothing could change an
 * allocation after creation. Levelling at a shrine changes one (Constantine:
 * "at level up they may increase a stat by 1 point"), so those two clauses now
 * have to be told how many points the run legitimately grew by.
 *
 * THIS IS NOT A LOOSENING. A run claiming points it did not buy is still
 * refused by name; what moved is that the expected total is `55 + granted` and
 * the per-cell ceiling rises by the same points, since a player may pour every
 * level into one stat.
 *
 * WHY THE SEAM IS HERE AND NOT IN THE SHRINE SCREEN, measured: `save.js` calls
 * `normalizeRunAttributes` inside the try whose catch ARCHIVES THE SAVE. A
 * level-up that only incremented `run.attributes` would look perfect on screen
 * and destroy the player's run at the next load.
 *
 * WARNING: THE HAZARD THIS FUNCTION SHIPPED WITH IS GONE, AND THE FIX WAS NOT A BETTER
 * ERROR MESSAGE. At `e05be89` it multiplied `run.levelUps` by a LIVE read of
 * `balance.levelUp.pointsPerLevel`. Constantine then asked for that number to be
 * a dial he turns between test runs — which would have made every in-flight save
 * fail this check the first time he turned it, and `save.js` ARCHIVES what fails
 * here. The right answer was to delete the dependency, not to soften the
 * refusal: the run records the points it was actually granted, at the moment it
 * was granted them, and this reads what the run recorded.
 *
 * **NOTHING IN THIS FUNCTION READS CONTENT ANY MORE.** No setting, no table and
 * no edit anywhere can refuse a save that was legal when it was written. That is
 * also why `source` is gone from the signature — a parameter nothing uses is an
 * invitation to start using it again.
 *
 * `levelUps` IS THE FALLBACK AND IT IS EXACT, NOT A GUESS. Runs saved by
 * `e05be89` carry `levelUps` and no `levelPoints`; THAT BUILD HAD EXACTLY ONE
 * POSSIBLE VALUE, 1, because the dial did not exist in it. So one point per
 * level is what those saves were made under — read off the build that wrote
 * them, never inferred from today's tables (Law 0 clause 5: the plausible guess
 * is the dangerous one).
 */
export function grantedAttributePoints(run) {
  // A skill level's attribute pick (SPEC §13.4o) is recorded beside the
  // levelled points, at the moment it is granted, the same way.
  const skill = run && Number.isInteger(run.skillAttributePoints) ? Math.max(0, run.skillAttributePoints) : 0;
  if (run && Number.isInteger(run.levelPoints)) return Math.max(0, run.levelPoints) + skill;
  return (run && Number.isInteger(run.levelUps) ? Math.max(0, run.levelUps) : 0) + skill;
}

export function orderedAttributes(source) {
  return tables(source).attributes.slice().sort((a, b) => a.order - b.order);
}

export function defaultCreationModeId(source) {
  const t = tables(source);
  const id = t.attributeRules && t.attributeRules.defaultMode;
  if (!isText(id) || !t.creationModes.some((m) => m && m.id === id)) {
    throw new Error(`attributeRules.defaultMode '${id}' does not resolve`);
  }
  return id;
}

export function creationMode(source, modeId = defaultCreationModeId(source)) {
  const mode = tables(source).creationModes.find((m) => m && m.id === modeId);
  if (!mode) throw new Error(`Unknown attribute creation mode '${modeId}'`);
  return mode;
}

/**
 * creationModeHasPoints(mode) → does this mode give a player points to place?
 *
 * Yes when any allocation can MOVE: a bonus pool to spend, or — with none —
 * baseline points that may be taken from one stat and put on another
 * (below-baseline allowed, with room both under and over the baseline).
 * Reading the pool alone made such a mode preset-only, so creation never
 * opened the editor for a redistribution the mode permits (Codex, #1255).
 */
export function creationModeHasPoints(mode) {
  if (!mode) return false;
  if (mode.bonusPool > 0) return true;
  return mode.belowBaseline !== 'forbid' && mode.minimum < mode.baseline && mode.maximum > mode.baseline;
}

export function creationModeSnapshot(source, modeId = defaultCreationModeId(source)) {
  return structuredClone(creationMode(source, modeId));
}

export function allocationTotal(source, modeId = defaultCreationModeId(source)) {
  const mode = creationMode(source, modeId);
  return mode.baseline * orderedAttributes(source).length + mode.bonusPool;
}

/** The neutral editor position: every authored attribute at this mode's baseline. */
export function baselineAttributeAllocation(source, modeId = defaultCreationModeId(source)) {
  const mode = creationMode(source, modeId);
  return Object.fromEntries(orderedAttributes(source).map((def) => [def.id, mode.baseline]));
}

function retiredNames(t) {
  const map = plainObject(t.attributeRules) ? t.attributeRules.retired : undefined;
  return plainObject(map) ? map : {};
}

// A split mapping moves a save's seats to its first target only, so the point total never grows.
function migrationSpecs(t) {
  const list = plainObject(t.attributeRules) ? t.attributeRules.migrations : undefined;
  if (!Array.isArray(list)) {
    return [];
  }
  return list.map((spec) => (Array.isArray(spec?.to) ? { ...spec, to: MigrationHeir(spec) } : spec));
}

function combineMergedValues(values, policy, weights, defaultValue) {
  if (policy === 'reset') {
    return Number.isFinite(defaultValue) ? Math.round(defaultValue) : 1;
  }
  if (!values.length) {
    return Number.isFinite(defaultValue) ? Math.round(defaultValue) : 1;
  }
  if (policy === 'sum') {
    return values.reduce((acc, item) => acc + item.value, 0);
  }
  if (policy === 'average') {
    const total = values.reduce((acc, item) => acc + item.value, 0);
    return Math.round(total / values.length);
  }
  if (policy === 'weighted' && plainObject(weights)) {
    let weightedSum = 0;
    let totalWeight = 0;
    for (const item of values) {
      const weight = Number(weights[item.id]);
      const safeWeight = Number.isFinite(weight) && weight >= 0 ? weight : 1;
      weightedSum += item.value * safeWeight;
      totalWeight += safeWeight;
    }
    return totalWeight > 0 ? Math.round(weightedSum / totalWeight) : Math.max(...values.map((item) => item.value));
  }
  return Math.max(...values.map((item) => item.value));
}

function mergedRuleWeight(numeric, policy, weights)
{
  const values = numeric.map((item) => item.value);
  const total = values.reduce((acc, value) => acc + value, 0);
  if (policy === 'sum')
  {
    return total;
  }
  if (policy === 'average')
  {
    return total / numeric.length;
  }
  if (policy !== 'weighted' || !plainObject(weights))
  {
    return Math.max(...values);
  }
  let sum = 0;
  let totalWeight = 0;
  for (const item of numeric)
  {
    const weight = Number(weights[item.id]);
    const safeWeight = Number.isFinite(weight) && weight >= 0
      ? weight
      : 1;
    sum += item.value * safeWeight;
    totalWeight += safeWeight;
  }
  return totalWeight > 0
    ? sum / totalWeight
    : Math.max(...values);
}

// A row's attribute references outside its weights: `sourceStat` and the `maxOf` list.
function migrateRuleReferences(row, fromIds, toId)
{
  let changed = false;
  if (row.sourceStat && fromIds.includes(row.sourceStat))
  {
    row.sourceStat = toId;
    changed = true;
  }
  if (!Array.isArray(row.maxOf) || !row.maxOf.some((id) => fromIds.includes(id)))
  {
    return changed;
  }
  const mapped = [...new Set(row.maxOf.map((id) => (fromIds.includes(id)
    ? toId
    : id)))];
  if (mapped.length > 1)
  {
    row.maxOf = mapped;
  }
  else
  {
    delete row.maxOf;
  }
  return true;
}

function migrateRuleRowByPolicy(row, fromIds, toId, policy, weights)
{
  const present = fromIds.filter((id) => Object.hasOwn(row, id));
  const referencesChanged = migrateRuleReferences(row, fromIds, toId);
  if (!present.length)
  {
    return referencesChanged;
  }
  const numeric = present.map((id) => ({ id, value: Number(row[id]) || 0 }));
  for (const id of present)
  {
    delete row[id];
  }
  if (!Object.hasOwn(row, toId))
  {
    row[toId] = mergedRuleWeight(numeric, policy, weights);
  }
  return true;
}

// The retired ids one authored migration carries to its heir; empty for a malformed spec.
function migrationFromIds(spec)
{
  const wellFormed = plainObject(spec)
    && Array.isArray(spec.from)
    && isText(spec.to)
    && spec.to;
  if (!wellFormed)
  {
    return [];
  }
  return spec.from.filter((id) => isText(id) && id !== spec.to);
}

// Merge one migration's retired seats into its heir, in place; null when there is nothing to move
// or the heir is already held (a save with both is refused later, by name).
function mergeRetiredSeats(values, spec, fromIds, policy)
{
  const present = fromIds.filter((id) => Object.hasOwn(values, id));
  if (!present.length || Object.hasOwn(values, spec.to))
  {
    return null;
  }
  const entries = present.map((id) => ({ id, value: Number(values[id]) || 0 }));
  const before = Object.fromEntries(present.map((id) => [id, values[id]]));
  const combined = combineMergedValues(entries, policy, spec.weights, spec.defaultValue);
  for (const id of present)
  {
    delete values[id];
  }
  values[spec.to] = combined;
  return {
    present,
    before,
    combined,
  };
}

// Every rule table a persisted derived-stat snapshot carries: the folded rules and, since
// schema 22, the unfolded base rules the Advanced override layer starts from.
function snapshotRuleTables(snapshot)
{
  if (!plainObject(snapshot))
  {
    return [];
  }
  return SNAPSHOT_RULE_HOMES
    .map((home) => snapshot[home])
    .filter((table) => plainObject(table) && plainObject(table.rules))
    .map((table) => table.rules);
}

function migrateRuleTable(rules, fromIds, spec, policy)
{
  let changed = false;
  for (const row of Object.values(rules))
  {
    if (!plainObject(row))
    {
      continue;
    }
    const classRows = plainObject(row.byClass)
      ? Object.values(row.byClass).filter(plainObject)
      : [];
    for (const target of [row, ...classRows])
    {
      const rowChanged = migrateRuleRowByPolicy(
        target,
        fromIds,
        spec.to,
        policy,
        spec.weights,
      );
      changed = rowChanged || changed;
    }
  }
  return changed;
}

// Every equipment-profile table a run persists, each keyed by profile id.
function equipmentProfileTables(run)
{
  const ruleSnapshot = run.equipmentProfileRuleSnapshot;
  const modeSnapshot = run.attributeModeSnapshot;
  const homes = [
    plainObject(ruleSnapshot) ? ruleSnapshot.profiles : undefined,
    plainObject(modeSnapshot) ? modeSnapshot.equipmentProfiles : undefined,
  ];
  return homes.filter(plainObject);
}

function migrateProfileScaling(profiles, fromIds, toId)
{
  let changed = false;
  for (const profile of Object.values(profiles))
  {
    if (!plainObject(profile) || !fromIds.includes(profile[PROFILE_SCALING_KEY]))
    {
      continue;
    }
    profile[PROFILE_SCALING_KEY] = toId;
    changed = true;
  }
  return changed;
}

function applyAttributeMigrations(run, t) {
  const specs = migrationSpecs(t);
  if (!specs.length) return;
  const activeIds = t.attributes.map((attr) => attr?.id).filter(isText);
  const ruleTables = snapshotRuleTables(run.derivedStatRuleSnapshot);
  const profileTables = equipmentProfileTables(run);
  let allocationChanged = false;
  let rulesChanged = false;
  for (const spec of specs) {
    const fromIds = migrationFromIds(spec);
    if (!fromIds.length) continue;
    const policy = spec.policy || DEFAULT_MERGE_POLICY;
    const merged = plainObject(run.attributes)
      ? mergeRetiredSeats(run.attributes, spec, fromIds, policy)
      : null;
    if (merged)
    {
      const { present, before, combined } = merged;
      allocationChanged = true;
      note(run, {
        kind: 'rename',
        site: 'attributes.js:applyAttributeMigrations',
        field: `attributes.${spec.to}`,
        was: before,
        now: { [spec.to]: combined },
        why: `migrated legacy attribute(s) [${present.join(', ')}] -> '${spec.to}'`
          + ` using policy '${policy}'`,
      });
    }
    for (const rules of ruleTables)
    {
      rulesChanged = migrateRuleTable(rules, fromIds, spec, policy) || rulesChanged;
    }
    for (const profiles of profileTables)
    {
      rulesChanged = migrateProfileScaling(profiles, fromIds, spec.to) || rulesChanged;
    }
  }
  if (allocationChanged || rulesChanged)
  {
    runsWithMigratedAttributes.add(run);
  }
  if (allocationChanged && plainObject(run.attributes) && plainObject(run.attributeModeSnapshot)) {
    const mode = run.attributeModeSnapshot;
    const total = activeIds.reduce((sum, id) => sum + (Number.isInteger(run.attributes[id]) ? run.attributes[id] : 0), 0);
    const granted = grantedAttributePoints(run);
    if (mode.redistribution === 'fixedTotal') {
      const neededBonus = total - (mode.baseline * activeIds.length) - granted;
      if (Number.isInteger(neededBonus) && neededBonus >= 0 && neededBonus !== mode.bonusPool) {
        mode.bonusPool = neededBonus;
      }
    }
  }
}

function allocationProblems(t, classId, modeId, values, path, granted = 0, modeSnapshot = undefined) {
  const problems = [];
  const attrs = t.attributes.slice().sort((a, b) => a.order - b.order);
  const mode = modeSnapshot || t.creationModes.find((m) => m && m.id === modeId);
  if (modeSnapshot && (!plainObject(modeSnapshot) || modeSnapshot.id !== modeId)) {
    problems.push({ path: 'attributeModeSnapshot', msg: `must be a snapshot for creation mode '${modeId}'` });
  }
  if (!mode) problems.push({ path: 'attributeMode', msg: `unknown creation mode '${modeId}'` });
  if (!t.classes.some((c) => c && c.id === classId)) problems.push({ path: 'class', msg: `unknown class '${classId}'` });
  if (!plainObject(values)) {
    problems.push({ path, msg: 'must be a plain object keyed by attribute id' });
    return problems;
  }
  const ids = attrs.map((a) => a && a.id).filter(isText);
  const retired = retiredNames(t);
  for (const id of ids) if (!Object.hasOwn(values, id)) problems.push({ path: `${path}.${id}`, msg: 'missing attribute cell' });
  for (const id of Object.keys(values)) {
    if (ids.includes(id)) continue;
    problems.push({ path: `${path}.${id}`, msg: Object.hasOwn(retired, id)
      ? `'${id}' is a retired attribute id (its heir is '${retired[id]}')`
      : `unknown attribute id '${id}'` });
  }
  if (!mode) return problems;
  let total = 0;
  let allIntegers = true;
  for (const id of ids) {
    const value = values[id];
    if (!Number.isInteger(value)) {
      allIntegers = false;
      problems.push({ path: `${path}.${id}`, msg: 'must be an integer' });
      continue;
    }
    const floor = mode.belowBaseline === 'forbid' ? Math.max(mode.minimum, mode.baseline) : mode.minimum;
    // The ceiling rises with granted points because a player may pour every
    // level into one stat; the FLOOR does not move, because nothing about
    // levelling can take a point away.
    const ceiling = mode.maximum + granted;
    if (value < floor || value > ceiling) {
      problems.push({ path: `${path}.${id}`, msg: granted
        ? `must be between ${floor} and ${ceiling} for mode '${mode.id}' with ${granted} levelled point(s)`
        : `must be between ${floor} and ${ceiling} for mode '${mode.id}'` });
    }
    total += value;
  }
  if (allIntegers && mode.redistribution === 'fixedTotal') {
    const expected = mode.baseline * ids.length + mode.bonusPool + granted;
    if (total !== expected) {
      problems.push({ path, msg: granted
        ? `total ${total} must equal ${expected} for mode '${mode.id}' with ${granted} levelled point(s)`
        : `total ${total} must equal ${expected} for mode '${mode.id}'` });
    }
  }
  return problems;
}

export function attributeAllocationProblems(source, classId, modeId, values, path = 'attributes', granted = 0, modeSnapshot = undefined) {
  return allocationProblems(tables(source), classId, modeId, values, path, granted, modeSnapshot);
}

export function classAttributePreset(source, classId, modeId = defaultCreationModeId(source)) {
  const t = tables(source);
  const values = t.attributeRules && t.attributeRules.presets
    && t.attributeRules.presets[modeId] && t.attributeRules.presets[modeId][classId];
  const path = `attributeRules.presets.${modeId}.${classId}`;
  const problems = allocationProblems(t, classId, modeId, values, path);
  if (problems.length) throw new Error(problems.map((p) => `${p.path}: ${p.msg}`).join('; '));
  return Object.fromEntries(orderedAttributes(source).map((def) => [def.id, values[def.id]]));
}

/**
 * Carry retired attribute weights in derived-stat rule rows (keyed by row id) to their heirs, in
 * place, by the authored attributeRules.migrations. Returns true when any row changed.
 */
export function MigrateRetiredRuleRows(rows, source)
{
  if (!plainObject(rows))
  {
    return false;
  }
  let changed = false;
  for (const spec of migrationSpecs(tables(source)))
  {
    const fromIds = migrationFromIds(spec);
    if (!fromIds.length)
    {
      continue;
    }
    const policy = spec.policy || DEFAULT_MERGE_POLICY;
    changed = migrateRuleTable(rows, fromIds, spec, policy) || changed;
  }
  return changed;
}

/**
 * A copy of an attribute allocation with retired seats merged into their heirs by the authored
 * attributeRules.migrations; an allocation already on live seats comes back equal.
 */
export function MigrateRetiredAllocation(values, source)
{
  if (!plainObject(values))
  {
    return values;
  }
  const migrated = { ...values };
  for (const spec of migrationSpecs(tables(source)))
  {
    const policy = spec.policy || DEFAULT_MERGE_POLICY;
    mergeRetiredSeats(migrated, spec, migrationFromIds(spec), policy);
  }
  return migrated;
}

/** True once after a load moved the run's attribute seats: its persisted pools are stale. */
export function TakeAttributeMigration(run)
{
  return runsWithMigratedAttributes.delete(run);
}

/**
 * migrateRetiredAttributeNames(run, source) — heal a persisted run written
 * under a since-retired attribute id, IN PLACE, before validation rules on it.
 *
 * The one legitimate carrier is a save from before the rename ('constitution'
 * held the HP seat 2026-08-11 → 2026-08-14, d465cfc). Such a save spells the
 * dead name in exactly two persisted homes, and this walks both:
 *   · run.attributes — the allocation keys;
 *   · run.derivedStatRuleSnapshot.rules.rules[*].sourceStat — the snapshot
 *     restoreDerivedStatRuleSnapshot would otherwise refuse.
 *
 * DELIBERATE: a run carrying BOTH the dead name and its heir in one
 * allocation is NOT migrated — it falls through to validation and is refused
 * by name (Law 0 clause 5: a wrong-but-reasonable guess is invisible; this
 * save has two claims on one seat and no honest way to pick).
 */
export function migrateRetiredAttributeNames(run, source) {
  const t = tables(source);
  applyAttributeMigrations(run, t);
  const retired = retiredNames(t);
  for (const [dead, heir] of Object.entries(retired)) {
    const snapshot = run.derivedStatRuleSnapshot;
    const rules = snapshot && plainObject(snapshot.rules) && plainObject(snapshot.rules.rules)
      ? snapshot.rules.rules : null;
    const allocationDead = plainObject(run.attributes) && Object.hasOwn(run.attributes, dead);
    const allocationHeir = plainObject(run.attributes) && Object.hasOwn(run.attributes, heir);
    const sourceRows = rules ? Object.entries(rules).filter(([, rule]) => plainObject(rule)) : [];
    // A ROW SPELLS A SEAT EITHER WAY: as the retired `sourceStat`, or — since
    // ruleset 6 — as a weight key. Both are witnesses for the DEAD name.
    const spells = (rule, id) => rule.sourceStat === id || Object.hasOwn(rule, id);
    const snapshotDead = sourceRows.filter(([, rule]) => spells(rule, dead)).map(([id]) => id);
    // THE HEIR IS A WITNESS ONLY WHERE THE DEAD NAME COULD HAVE STOOD INSTEAD.
    // Every live ruleset-6 row carries a `constitution` weight, so counting
    // that as a competing claim would refuse to heal any save at all; the
    // genuine ambiguity is a row that carries BOTH spellings of one seat.
    const snapshotHeir = sourceRows.filter(([, rule]) => rule.sourceStat === heir
      || (Object.hasOwn(rule, heir) && spells(rule, dead))).map(([id]) => id);
    const deadPaths = [
      ...(allocationDead ? [`attributes.${dead}`] : []),
      ...snapshotDead.map((id) => `derivedStatRuleSnapshot.rules.rules.${id}.sourceStat`),
    ];
    const heirPaths = [
      ...(allocationHeir ? [`attributes.${heir}`] : []),
      ...snapshotHeir.map((id) => `derivedStatRuleSnapshot.rules.rules.${id}.sourceStat`),
    ];
    // Preflight before touching either carrier: mixed vocabularies are two
    // competing claims on one stat seat, even when they occur in different
    // persisted homes. Refuse atomically and name every witness.
    if (deadPaths.length && heirPaths.length) {
      throw new Error(`Mixed retired attribute '${dead}' and heir '${heir}' at ${[...deadPaths, ...heirPaths].join(', ')}`);
    }
    if (allocationDead) {
      note(run, {
        kind: 'rename',
        site: 'attributes.js:migrateRetiredAttributeNames',
        field: `attributes.${dead}`,
        was: { [dead]: run.attributes[dead] },
        now: { [heir]: run.attributes[dead] },
        why: `the retired seat '${dead}' was carried to its heir '${heir}', points intact`,
      });
      run.attributes[heir] = run.attributes[dead];
      delete run.attributes[dead];
    }
    if (rules) {
      const moved = [];
      for (const [id, rule] of Object.entries(rules)) {
        if (!plainObject(rule)) continue;
        let carried = false;
        if (rule.sourceStat === dead) { rule.sourceStat = heir; carried = true; }
        // A ruleset-6 snapshot spells the seat as a WEIGHT KEY. No save written
        // in the three-day window can carry one, but a snapshot restored from
        // such a save and re-written in the one format would, so the heal walks
        // both spellings rather than one and a promise. The preflight above has
        // already refused a row that carries the heir as well, so this can
        // never overwrite a live weight.
        if (Object.hasOwn(rule, dead)) { rule[heir] = rule[dead]; delete rule[dead]; carried = true; }
        if (carried) moved.push(id);
      }
      if (moved.length) {
        note(run, {
          kind: 'rename',
          site: 'attributes.js:migrateRetiredAttributeNames',
          field: 'derivedStatRuleSnapshot.rules.rules[*].sourceStat',
          was: { [dead]: moved },
          now: { [heir]: moved },
          why: `${moved.length} persisted snapshot rule(s) re-pointed from '${dead}' to '${heir}'`,
        });
      }
    }
  }
  return run;
}

export function normalizeRunAttributes(run, registries) {
  const modeAbsent = run.attributeMode === undefined;
  const valuesAbsent = run.attributes === undefined;
  if (modeAbsent !== valuesAbsent) throw new Error('attributeMode and attributes must both be present or both be absent');
  if (modeAbsent && run.attributeModeSnapshot !== undefined) throw new Error('attributeModeSnapshot requires attributeMode and attributes');
  migrateRetiredAttributeNames(run, registries);
  if (modeAbsent) {
    run.attributeMode = defaultCreationModeId(registries);
    run.attributes = classAttributePreset(registries, run.class, run.attributeMode);
    run.attributeModeSnapshot = creationModeSnapshot(registries, run.attributeMode);
    // ONE OF THE THREE UNGATED HEALS, and the one that started this: the pair is
    // optional in RUN_SHAPE with no schemaVersion gate, so a CURRENT-schema save
    // whose allocation is gone comes back wearing the class preset. Somebody
    // else's build. It still does; it says so now, with the schemaVersion of the
    // save it happened to, which is the number the parked refuse question turns on.
    note(run, {
      kind: 'heal',
      site: 'attributes.js:normalizeRunAttributes',
      field: 'attributes+attributeMode',
      was: undefined,
      now: { attributeMode: run.attributeMode, attributes: { ...run.attributes } },
      why: `absent in the save: REFILLED FROM THE CLASS PRESET for '${run.class}' — this is a plausible allocation, not the player's`,
    });
    return run;
  }
  if (run.attributeModeSnapshot === undefined) {
    run.attributeModeSnapshot = creationModeSnapshot(registries, run.attributeMode);
    note(run, {
      kind: 'heal',
      site: 'attributes.js:normalizeRunAttributes(mode snapshot)',
      field: 'attributeModeSnapshot',
      was: undefined,
      now: structuredClone(run.attributeModeSnapshot),
      why: `pre-snapshot save: creation rules for '${run.attributeMode}' were captured once before validation`,
    });
  }
  // THE ALLOCATION IS JUDGED AGAINST CREATION PLUS WHAT WAS LEVELLED. A run
  // that has bought no levels is judged by exactly the rules it always was —
  // `granted` is 0 and every message is byte-for-byte the one it printed
  // before.
  const problems = attributeAllocationProblems(
    registries, run.class, run.attributeMode, run.attributes, 'attributes',
    grantedAttributePoints(run), run.attributeModeSnapshot,
  );
  if (problems.length) throw new Error(problems.map((p) => `${p.path}: ${p.msg}`).join('; '));
  run.attributes = Object.fromEntries(orderedAttributes(registries).map((def) => [def.id, run.attributes[def.id]]));
  return run;
}

export function attributeContentProblems(source) {
  const t = tables(source);
  const out = [];
  if (!t.attributes.length) out.push({ path: 'attributes', msg: 'must define at least one attribute' });
  if (!t.creationModes.length) out.push({ path: 'creationModes', msg: 'must define at least one creation mode' });
  const orders = new Map();
  for (const attr of t.attributes) {
    if (!attr || !isText(attr.id) || !attr.id) continue;
    if (!Number.isInteger(attr.order) || attr.order < 0) out.push({ path: `attributes.${attr.id}.order`, msg: 'must be a non-negative integer' });
    else if (orders.has(attr.order)) out.push({ path: `attributes.${attr.id}.order`, msg: `duplicates order ${attr.order} used by '${orders.get(attr.order)}'` });
    else orders.set(attr.order, attr.id);
  }
  for (const mode of t.creationModes) {
    if (!mode || !isText(mode.id) || !mode.id) continue;
    const path = `creationModes.${mode.id}`;
    if (Number.isInteger(mode.minimum) && Number.isInteger(mode.baseline) && mode.minimum > mode.baseline) out.push({ path, msg: `minimum ${mode.minimum} exceeds baseline ${mode.baseline}` });
    if (Number.isInteger(mode.baseline) && Number.isInteger(mode.maximum) && mode.baseline > mode.maximum) out.push({ path, msg: `baseline ${mode.baseline} exceeds maximum ${mode.maximum}` });
    if (Number.isInteger(mode.bonusPool) && mode.bonusPool < 0) out.push({ path: `${path}.bonusPool`, msg: 'must be >= 0' });
  }
  if (!plainObject(t.attributeRules)) return [...out, { path: 'attributeRules', msg: 'must be a plain object' }];
  // Retired vocabulary (content/retiredNames.js): a dead name may never
  // return as an attribute id — the refusal names it — and its heir must be
  // a live one, or the load-door healing would migrate saves onto a ghost.
  const liveIds = t.attributes.map((a) => a && a.id).filter(isText);
  for (const [dead, heir] of Object.entries(retiredNames(t))) {
    if (liveIds.includes(dead)) out.push({ path: `attributes.${dead}`, msg: `'${dead}' is a retired attribute id (heir '${heir}') and may not return as a row` });
    if (!liveIds.includes(heir)) out.push({ path: `attributeRules.retired.${dead}`, msg: `heir '${heir}' is not a live attribute id` });
    // THE THIRD CONTENT HOME THE DEAD NAME HAD, and since ruleset 6 it is a
    // WEIGHT KEY rather than a `sourceStat`. The derived-stat validator would
    // refuse it as an unknown field; that is true but says nothing about why,
    // and the whole point of the retired map is that the refusal names the
    // retirement.
    const rules = plainObject(t.derivedStatRules) && plainObject(t.derivedStatRules.rules)
      ? t.derivedStatRules.rules : {};
    for (const [id, rule] of Object.entries(rules)) {
      if (!plainObject(rule)) continue;
      if (Object.hasOwn(rule, dead)) out.push({ path: `derivedStatRules.rules.${id}.${dead}`, msg: `'${dead}' is a retired attribute id (its heir is '${heir}')` });
      if (rule.sourceStat === dead) out.push({ path: `derivedStatRules.rules.${id}.sourceStat`, msg: `'${dead}' is a retired attribute id (its heir is '${heir}')` });
    }
  }
  const modeIds = t.creationModes.map((m) => m && m.id).filter(isText);
  const classIds = t.classes.map((c) => c && c.id).filter(isText);
  const presets = plainObject(t.attributeRules.presets) ? t.attributeRules.presets : {};
  for (const id of Object.keys(presets)) if (!modeIds.includes(id)) out.push({ path: `attributeRules.presets.${id}`, msg: `unknown creation mode '${id}'` });
  for (const modeId of modeIds) {
    const byClass = presets[modeId];
    if (!plainObject(byClass)) {
      out.push({ path: `attributeRules.presets.${modeId}`, msg: 'missing mode preset table' });
      continue;
    }
    for (const id of Object.keys(byClass)) if (!classIds.includes(id)) out.push({ path: `attributeRules.presets.${modeId}.${id}`, msg: `unknown class '${id}'` });
    for (const classId of classIds) {
      const path = `attributeRules.presets.${modeId}.${classId}`;
      if (!Object.hasOwn(byClass, classId)) out.push({ path, msg: 'missing class × mode preset cell' });
      else out.push(...allocationProblems(t, classId, modeId, byClass[classId], path));
    }
  }
  return out;
}

/**
 * A PRESET MUST BE ABLE TO HOLD ITS OWN CLASS'S STARTING GEAR (plan phase 9).
 * The rebase moved every attribute and every equipment minimum at once, and
 * nothing cross-read the two: the Starseer's preset lost the Intelligence its
 * own staff asks for, so creation refused the character the table had just
 * authored. Summing to the mode total is not enough — the gear the class
 * starts in has to be holdable by the points the class starts with.
 *
 * ONE HOME, TWO DOORS. The content door (model/validate.js) and the Advanced
 * settings door (model/advancedConfig.js) both ask this question, and they
 * must answer it the same way: Settings used to accept a preset edit that the
 * boot then threw the WHOLE configuration away over, behind a generic
 * "unchanged" notice (review, #1217).
 *
 * WHAT IS CROSS-READ: the baseline kit's two hands, and every armour creation
 * offers that class. The armour half is green today — every class's default
 * outfit carries no minimum — and it is written anyway, because the defect
 * this check was added for named the Nightweave as well as the Ash Staff, and
 * a door that covers half of what it claims is a door that goes quiet on the
 * other half (review, #1217).
 *
 * `presets` is the whole `attributeRules.presets` table, so a caller editing
 * one mode passes its own edit rather than the content's.
 */
export function presetGearProblems({ presets, defaultMode, startingKits, equipmentRequirements, creationClasses }) {
  const out = [];
  const byClass = plainObject(presets) ? presets[defaultMode] : null;
  const reqRows = Array.isArray(equipmentRequirements) ? equipmentRequirements : [];
  if (!plainObject(byClass) || !reqRows.length) return out;
  const minimaFor = (itemId) => reqRows.filter((row) => row && row.itemId === itemId);
  const check = (classId, itemId, what) => {
    const allocation = byClass[classId];
    if (!plainObject(allocation)) return;
    for (const row of minimaFor(itemId)) {
      const have = allocation[row.attributeId];
      if (!Number.isInteger(row.minimum) || !Number.isInteger(have) || have >= row.minimum) continue;
      out.push({
        path: `attributeRules.presets.${defaultMode}.${classId}.${row.attributeId}`,
        msg: `is ${have}, but the class's ${what} '${itemId}' asks ${row.minimum} — the preset cannot hold the gear it starts in`,
      });
    }
  };
  for (const kit of Array.isArray(startingKits) ? startingKits : []) {
    if (!kit || !kit.baseline) continue;
    for (const itemId of [kit.rightHand, kit.leftHand].filter(Boolean)) check(kit.classId, itemId, 'baseline kit item');
  }
  for (const [classId, row] of Object.entries(plainObject(creationClasses) ? creationClasses : {})) {
    for (const armourId of Array.isArray(row && row.armourIds) ? row.armourIds : []) {
      check(classId, armourId, 'starting armour');
    }
  }
  return out;
}
