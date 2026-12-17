// The approved stance list: its operations, and that the shipped list derives the shipped
// engine keys. Cases come from tests/fixtures/stance-list-cases.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  CopyBonusRow,
  DuplicateStance,
  EnabledStanceIds,
  RemoveStances,
  SetStancesEnabled,
  StanceListEngineKeys,
  StanceListProblems,
  StanceRulesProblems,
  UniqueStanceId,
} from '../src/model/stanceList.js';
import { mergeGameSettings } from '../engine/kernel/gameConfig.js';

const HERE = import.meta.url;
const readJson = path => JSON.parse(readFileSync(fileURLToPath(new URL(path, HERE)), 'utf8'));
const cases = readJson('./fixtures/stance-list-cases.json');
const defaults = readJson('../games/ashenspire/modules/stances/defaults.json');
const bundle = readJson('../games/ashenspire/bundles/core/bundle.json');
const ENGINE_KEYS = [
  'include',
  'beats',
  'neutral',
  'icons',
  'labels',
  'tags',
  'tagIcons',
  'tagLabels',
];

test('the shipped stance list derives the engine keys the game plays', () =>
{
  const played = mergeGameSettings(defaults, bundle.modules.stances.settings).triangle;
  const derived = StanceListEngineKeys(played.stances);
  for (const key of ENGINE_KEYS)
  {
    assert.deepEqual(derived[key], played[key], key);
  }
});

test('turning entries off removes them from the derived keys', () =>
{
  const off = SetStancesEnabled(cases.list, cases.disable.ids, false);
  const derived = StanceListEngineKeys(off);
  assert.deepEqual(derived.include, cases.disable.include);
  assert.deepEqual(derived.tags, cases.disable.tags);
  assert.deepEqual(EnabledStanceIds(off), cases.disable.include);
});

test('removing entries keeps the others in order', () =>
{
  const left = RemoveStances(cases.list, cases.remove.ids).map(entry => entry.id);
  assert.deepEqual(left, cases.remove.remaining);
});

test('a duplicate sits after its source with a fresh id and name', () =>
{
  const { id, newId, newName, position } = cases.duplicate;
  const copied = DuplicateStance(cases.list, id, cases.copyNameWord);
  assert.equal(copied.length, cases.list.length + 1);
  assert.equal(copied[position].id, newId);
  assert.equal(copied[position].name, newName);
  assert.deepEqual(copied[position].beats, cases.list[0].beats);
});

test('a new id skips the ones taken', () =>
{
  const { wanted, taken, result } = cases.uniqueIds;
  assert.equal(UniqueStanceId(taken.map(id => ({ id })), wanted), result);
});

test('copying a bonus row replaces the target numbers and keeps other keys', () =>
{
  const { rows, source, targets, expected } = cases.copyBonuses;
  assert.deepEqual(CopyBonusRow(rows, source, targets), expected);
});

test('the list problems name what stops a save', () =>
{
  for (const problem of cases.problems)
  {
    const off = SetStancesEnabled(cases.list, problem.disabled, false);
    const codes = StanceListProblems(off).map(row => row.code);
    assert.deepEqual(codes, problem.codes, problem.name);
  }
});

test('reads and predictions must name listed stances and tags', () =>
{
  const { triangle, codes } = cases.references;
  const found = StanceRulesProblems({ ...triangle, stances: cases.list }).map(row => row.code);
  assert.deepEqual(found, codes);
});

test('a duplicated tag stays off until it has a maneuver, and writes no undefined key', () =>
{
  const { id, newId, tags } = cases.duplicateTag;
  const copied = DuplicateStance(cases.list, id, cases.copyNameWord);
  const copy = copied.find(entry => entry.id === newId);
  assert.equal(copy.enabled, false);
  assert.deepEqual(StanceListEngineKeys(copied).tags, tags);
});
