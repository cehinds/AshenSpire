// tests/a3-lean-retune.test.mjs — the A3 lean retune (FINISH D28, 2026-09-27).
//
// Two rows of content/derivedStats.js moved, each sized from the simulator
// (`node tools/runsim.mjs 100 --seeded-seats --incoming`; the numbers are in
// the PR and in the rows' own comment):
//
//   energy.dexterity 0.2 → 0.25   the first extra Action at DEX 4, not 5
//   hp.base          30 → 51      the lowest stock pool covers the fleet's
//                                 p90 HP lost over a run's first three fights
//
// Every assertion below reads the authored row, never a copy of the number,
// and the last block is the FINISH A2–A4 configurability test: overriding each
// row moves the engine's own result.

import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { applyLevelUp, awardLevelXp, xpToNext } from '../src/model/levelup.js';

const REG = createRegistries(contentBundle);
const withRows = (patch) => {
  const bundle = { ...contentBundle, derivedStatRules: structuredClone(contentBundle.derivedStatRules) };
  for (const [id, fields] of Object.entries(patch)) Object.assign(bundle.derivedStatRules.rules[id], fields);
  return createRegistries(bundle);
};
// Historical Action-row tuning remains a version-1 compatibility contract;
// expansion version 2 deliberately unifies Actions with the Stamina row.
const run = (registries, classId, attributes) => createRunState({ seed: 0xa3, classId, registries, attributes, combatExpansionVersion: 1 });

// The flat HP each class's starting relic adds: the Reaver's medallion ten, the Starseer's shard six.
const RELIC_HP = { reaver: 10, starseer: 6, rogue: 0, herald: 0 };
const leanPreset = (classId) => contentBundle.attributeRules.presets.lean[classId];
// Earned points raise one attribute of a stock run to `target` (creation holds one point since 2026-11-28).
const LEVELS_FOR_POINTS = 3;
const POINTS_PER_LEVEL = 3;
function raiseTo(registries, classId, attributeId, target)
{
  const raised = run(registries, classId);
  const xp = Array.from({ length: LEVELS_FOR_POINTS }, (_, index) => xpToNext(registries, index + 1)).reduce((a, b) => a + b, 0);
  awardLevelXp(registries, raised, xp, { pointsPerLevel: POINTS_PER_LEVEL });
  raised.level.unspentPoints = Math.max(raised.level.unspentPoints, target - raised.attributes[attributeId]);
  while (raised.attributes[attributeId] < target)
  {
    applyLevelUp(registries, raised, attributeId);
  }
  return raised;
}

test('stock lean pools open on the retuned HP base', () => {
  const base = contentBundle.derivedStatRules.rules.hp.base;
  assert.equal(base, 51, 'hp.base is the A3 figure');
  // The 2026-10-06 primary-bonus retune keeps this base and gives one HP per CON, plus each starting relic's flat HP.
  const ids = ['reaver', 'starseer', 'rogue', 'herald'];
  const pools = Object.fromEntries(ids.map((id) => [id, run(REG, id).maxHp]));
  const expected = Object.fromEntries(ids.map((id) => [id, base + leanPreset(id).constitution + RELIC_HP[id]]));
  assert.deepEqual(pools, expected);
  for (const [id, hp] of Object.entries(pools)) assert.equal(run(REG, id).hp, hp, `${id} opens at full HP`);
});

test('the first extra Action is at DEX 4, reached with earned points', () => {
  assert.equal(contentBundle.derivedStatRules.rules.energy.dexterity, 0.25, 'energy.dexterity is the A3 figure');
  // Stock presets: nobody opens on DEX 4, so every class opens on 3.
  for (const id of ['reaver', 'starseer', 'rogue', 'herald']) assert.equal(run(REG, id).energyMax, 3, `${id} opens on 3 Actions`);
  // The Reaver reaches it with earned points, before level-based Energy growth.
  assert.equal(raiseTo(REG, 'reaver', 'dexterity', 3).energyMax, 3, 'DEX 3 is still 3 Actions');
  const reaver = raiseTo(REG, 'reaver', 'dexterity', 4);
  assert.equal(reaver.level.level, LEVELS_FOR_POINTS + 1);
  assert.equal(reaver.attributes.dexterity, 4);
  assert.equal(reaver.energyMax, 4, 'DEX 4 lands the fourth Action');
});

test('configurability (FINISH A2–A4): overriding each retuned row changes the engine result', () => {
  // hp.base: the stock Rogue's pool moves one for one with the row.
  const rogueCon = leanPreset('rogue').constitution;
  assert.equal(run(withRows({ hp: { base: 30 } }), 'rogue').maxHp, 30 + rogueCon, 'the base changes without changing the CON bonus');
  assert.equal(run(withRows({ hp: { base: 60 } }), 'rogue').maxHp, 60 + rogueCon);
  // energy.dexterity: DEX 4 gives the extra Action only while 4 × weight ≥ 1.
  assert.equal(raiseTo(withRows({ energy: { dexterity: 0.2 } }), 'rogue', 'dexterity', 4).energyMax, 3, 'the pre-A3 weight puts the step back at DEX 5');
  assert.equal(raiseTo(withRows({ energy: { dexterity: 0.5 } }), 'rogue', 'dexterity', 4).energyMax, 5, 'a heavier weight buys two');
});
