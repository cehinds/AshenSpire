import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BuildUsageIndex,
  CanRemoveWeight,
  IsEngineRead,
  IsRemovableGroup,
  UnweightedCandidates,
  WeightUses,
} from '../tools/score-studio/studio/weightUsage.js';

const cases = JSON.parse(readFileSync(
  new URL('./fixtures/weight-usage-cases.json', import.meta.url),
  'utf8',
));

test('a weight is used when a card or item holds its key, and says by whom', () =>
{
  const index = BuildUsageIndex(cases.entities);
  for (const [key, names] of Object.entries(cases.used))
  {
    const split = key.indexOf(':');
    const group = key.slice(0, split);
    const id = key.slice(split + 1);
    const uses = WeightUses(index, group, id);
    assert.deepEqual(uses.names.sort(), names, key);
    assert.equal(uses.used, names.length > 0, key);
  }
});

test('candidates are what the game names that the scoring has no weight for', () =>
{
  for (const [group, ids] of Object.entries(cases.candidates))
  {
    assert.deepEqual(UnweightedCandidates(cases.entities, group, cases.scoring), ids, group);
  }
});

test('adding a candidate removes it from the candidates; removing a weight makes it unused', () =>
{
  const scoring = structuredClone(cases.scoring);
  scoring.effects.newOp = { weight: 0, per: 1 };
  assert.deepEqual(UnweightedCandidates(cases.entities, 'effects', scoring), []);
  delete scoring.effects.gainEnergy;
  assert.deepEqual(UnweightedCandidates(cases.entities, 'effects', scoring), ['gainEnergy']);
});

test('only effects, statuses, keywords and tags can be removed or added', () =>
{
  for (const group of ['effects', 'statuses', 'keywords', 'tags'])
  {
    assert.equal(IsRemovableGroup(group), true);
  }
  assert.equal(IsRemovableGroup('costs'), false);
  assert.equal(IsRemovableGroup('rank'), false);
});

const usageConfig = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/weightUsage.json', import.meta.url),
  'utf8',
));

test('every key the scorer or generator quotes is on the engine list and is never removable', async () =>
{
  const { scoring } = await import('../src/content/generated/scoring.js');
  const index = BuildUsageIndex([]);
  for (const group of ['effects', 'keywords'])
  {
    for (const key of Object.keys(scoring[group]))
    {
      const quoted = new RegExp(`['"\`]${key}['"\`]|\.${key}\b`);
      const read = usageConfig.scannedModules.some(file =>
        quoted.test(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')));
      if (read)
      {
        assert.ok(usageConfig.engineReads[group].includes(key), `${group}:${key} missing from engineReads`);
      }
    }
    for (const key of usageConfig.engineReads[group])
    {
      assert.equal(IsEngineRead(group, key, scoring), true);
      assert.equal(CanRemoveWeight(index, group, key, scoring), false, `${group}:${key}`);
    }
  }
  for (const field of usageConfig.engineTagFields)
  {
    const tag = scoring.cardModel[field];
    assert.equal(IsEngineRead('tags', tag, scoring), true, tag);
    assert.equal(CanRemoveWeight(index, 'tags', tag, scoring), false, tag);
  }
  for (const key of Object.keys(scoring.statuses))
  {
    assert.equal(CanRemoveWeight(index, 'statuses', key, scoring), false, `statuses:${key}`);
  }
});

test('ScoreCard still scores every core card after every removable weight is removed', async () =>
{
  const { scoring } = await import('../src/content/generated/scoring.js');
  const { registries } = await import('../tools/lib/cardBudgetMeasure.mjs');
  const { measureCards } = await import('../tools/combat-power-report.mjs');
  const { ScoreCard } = await import('../src/model/combatPower.js');
  const cards = registries.cards.all();
  const index = BuildUsageIndex(cards);
  const pared = structuredClone(scoring);
  let removed = 0;
  for (const group of usageConfig.removableGroups)
  {
    for (const key of Object.keys(pared[group] || {}))
    {
      if (!key.startsWith('$') && CanRemoveWeight(index, group, key, scoring))
      {
        delete pared[group][key];
        removed += 1;
      }
    }
  }
  assert.ok(removed > 0);
  for (const [id, face] of Object.entries(measureCards()))
  {
    const before = ScoreCard(face, scoring);
    const after = ScoreCard(face, pared);
    assert.equal(after.raw, before.raw, id);
    assert.deepEqual(after.parts, before.parts, id);
  }
});
