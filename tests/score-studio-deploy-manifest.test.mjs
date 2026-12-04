// The local deploy manifest's pure updates and the server manifest built from it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildManifest,
  EmptyDeploy,
  IsDeployed,
  MoveDeployed,
  ParseDeploy,
  PruneMissing,
  RemoveDeployed,
  SetDeployMode,
  SetMergeStrategy,
  ToggleDeployed,
} from '../tools/score-studio/studio/deployManifest.js';

const DECK = {
  id: 'deck_a',
  kind: 'deck',
  deployMode: 'replaceStarting',
};
const LOADOUT = {
  id: 'loadout_b',
  kind: 'loadout',
  deployMode: 'addToPool',
};

function deployed(...entries)
{
  return entries.reduce(ToggleDeployed, EmptyDeploy());
}

test('toggling adds a list at the end and removes it the second time', () =>
{
  const both = deployed(DECK, LOADOUT);
  assert.deepEqual(both.lists.map(entry => entry.id), ['deck_a', 'loadout_b']);
  assert.equal(IsDeployed(both, 'deck_a'), true);
  const without = ToggleDeployed(both, DECK);
  assert.deepEqual(without.lists.map(entry => entry.id), ['loadout_b']);
  assert.equal(IsDeployed(without, 'deck_a'), false);
});

test('moving a list reorders the deploy and ignores a bad index', () =>
{
  const both = deployed(DECK, LOADOUT);
  assert.deepEqual(MoveDeployed(both, 0, 1).lists.map(entry => entry.id), ['loadout_b', 'deck_a']);
  assert.equal(MoveDeployed(both, 0, 5), both);
  assert.equal(MoveDeployed(both, 1, 1), both);
});

test('mode and merge strategy change without touching the other lists', () =>
{
  const both = deployed(DECK, LOADOUT);
  const moded = SetDeployMode(both, 'deck_a', 'overrideRewards');
  assert.equal(moded.lists[0].deployMode, 'overrideRewards');
  assert.equal(moded.lists[1].deployMode, 'addToPool');
  assert.equal(SetMergeStrategy(both, 'orderedStack').mergeStrategy, 'orderedStack');
  assert.equal(RemoveDeployed(both, 'deck_a').lists.length, 1);
});

test('a stored deploy is made safe: unknown kinds, repeats and a missing strategy', () =>
{
  const parsed = ParseDeploy({
    lists: [
      DECK,
      DECK,
      {
        id: 'x',
        kind: 'wizard',
      },
      { kind: 'deck' },
      {
        id: 'loadout_b',
        kind: 'loadout',
      },
    ],
  });
  assert.deepEqual(parsed.lists.map(entry => entry.id), ['deck_a', 'loadout_b']);
  assert.equal(parsed.lists[1].deployMode, 'replaceStarting');
  assert.equal(parsed.mergeStrategy, 'lastWins');
  assert.deepEqual(ParseDeploy(null), EmptyDeploy());
});

test('the server manifest carries each kind in its own field and skips lists that are gone', () =>
{
  const lists = {
    'deck:deck_a': {
      id: 'deck_a',
      name: 'Opening',
      assignedClassId: 'fixtureClass',
      entries: ['fixture.cardA'],
      deployEntries: [
        'fixture.cardA',
        'fixture.cardA',
        'fixture.cardA',
      ],
    },
    'loadout:loadout_b': {
      id: 'loadout_b',
      name: 'Gear',
      entries: ['weapon:sword'],
    },
  };
  const manifest = BuildManifest(
    deployed(DECK, LOADOUT, {
      id: 'deck_gone',
      kind: 'deck',
    }),
    (kind, id) => lists[`${kind}:${id}`] || null,
  );
  assert.equal(manifest.schema, 'ashenspire.studio.deploy.v1');
  assert.equal(manifest.mergeStrategy, 'lastWins');
  assert.deepEqual(manifest.lists, [
    {
      id: 'deck_a',
      kind: 'deck',
      name: 'Opening',
      assignedClassId: 'fixtureClass',
      cardIds: [
        'fixture.cardA',
        'fixture.cardA',
        'fixture.cardA',
      ],
      deployMode: 'replaceStarting',
    },
    {
      id: 'loadout_b',
      kind: 'loadout',
      name: 'Gear',
      assignedClassId: null,
      itemKeys: ['weapon:sword'],
      deployMode: 'addToPool',
    },
  ]);
});

test('pruning drops the lists that no longer exist', () =>
{
  const pruned = PruneMissing(deployed(DECK, LOADOUT), (kind, id) => id === 'loadout_b');
  assert.deepEqual(pruned.lists.map(entry => entry.id), ['loadout_b']);
});
