import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BuildUsageIndex,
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
  delete scoring.effects.damage;
  assert.deepEqual(UnweightedCandidates(cases.entities, 'effects', scoring), ['damage']);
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
