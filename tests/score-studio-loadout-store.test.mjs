import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AddItemsToLoadout,
  CreateLoadout,
  GetLoadout,
  ListLoadouts,
  LoadShippedLoadouts,
  LoadoutsChanged,
  LoadoutsDocument,
  LoadoutsLoaded,
  MergeLoadouts,
  OnLoadoutsChanged,
  RemoveItemsFromLoadout,
  RemoveLoadout,
  ReplaceLoadouts,
  SetLoadoutBeforeChange,
  UpsertLoadout,
} from '../tools/score-studio/loadoutStore.js';
import {
  buildStudioBundle,
  parseStudioBundle,
} from '../tools/score-studio/customDecks.js';

const CLASS_ID = 'starseer';
const FIRST_KEY = 'weapon:a';
const SECOND_KEY = 'armour:b';
const THIRD_KEY = 'relic:c';
const NAME = 'Opening Kit';

function fresh()
{
  SetLoadoutBeforeChange(null);
  ReplaceLoadouts([]);
}

test('create adds a normalized loadout with a unique id', () =>
{
  fresh();
  const first = CreateLoadout({ name: NAME, assignedClassId: CLASS_ID, itemKeys: [FIRST_KEY, FIRST_KEY] });
  const second = CreateLoadout({ name: NAME });
  assert.equal(first.kind, 'loadout');
  assert.deepEqual(first.itemKeys, [FIRST_KEY]);
  assert.equal(first.assignedClassId, CLASS_ID);
  assert.notEqual(first.id, second.id);
  assert.equal(second.assignedClassId, null);
  assert.equal(ListLoadouts().length, 2);
});

test('upsert replaces by id, keeps createdAt and appends a new id', () =>
{
  fresh();
  const created = CreateLoadout({ name: NAME });
  const renamed = UpsertLoadout({ ...created, name: 'Renamed' });
  assert.equal(GetLoadout(created.id).name, 'Renamed');
  assert.equal(renamed.createdAt, created.createdAt);
  UpsertLoadout({ id: 'loadout_other', name: 'Other' });
  assert.deepEqual(ListLoadouts().map((row) => row.id), [created.id, 'loadout_other']);
});

test('adding items twice is idempotent and announces once', () =>
{
  fresh();
  const created = CreateLoadout({ name: NAME });
  let announcements = 0;
  const stop = OnLoadoutsChanged(() =>
  {
    announcements += 1;
  });
  AddItemsToLoadout(created.id, [FIRST_KEY, SECOND_KEY]);
  AddItemsToLoadout(created.id, [SECOND_KEY, FIRST_KEY]);
  stop();
  assert.deepEqual(GetLoadout(created.id).itemKeys, [FIRST_KEY, SECOND_KEY]);
  assert.equal(announcements, 1);
});

test('removing items drops only those keys and an unknown id returns null', () =>
{
  fresh();
  const created = CreateLoadout({ name: NAME, itemKeys: [FIRST_KEY, SECOND_KEY, THIRD_KEY] });
  RemoveItemsFromLoadout(created.id, [SECOND_KEY, 'missing']);
  assert.deepEqual(GetLoadout(created.id).itemKeys, [FIRST_KEY, THIRD_KEY]);
  assert.equal(AddItemsToLoadout('nope', [FIRST_KEY]), null);
});

test('remove deletes a loadout once', () =>
{
  fresh();
  const created = CreateLoadout({ name: NAME });
  assert.equal(RemoveLoadout(created.id), true);
  assert.equal(RemoveLoadout(created.id), false);
  assert.equal(GetLoadout(created.id), null);
});

test('the before-change hook runs before each mutation, not on replace', () =>
{
  fresh();
  const order = [];
  SetLoadoutBeforeChange(() => order.push(`before:${ListLoadouts().length}`));
  CreateLoadout({ name: NAME });
  ReplaceLoadouts([]);
  assert.deepEqual(order, ['before:0']);
  SetLoadoutBeforeChange(null);
});

test('the unsubscribe function stops the callback', () =>
{
  fresh();
  let announcements = 0;
  const stop = OnLoadoutsChanged(() =>
  {
    announcements += 1;
  });
  CreateLoadout({ name: NAME });
  stop();
  CreateLoadout({ name: NAME });
  assert.equal(announcements, 1);
});

test('the shipped document round-trips and a missing file leaves an empty list', async () =>
{
  fresh();
  CreateLoadout({ name: NAME, itemKeys: [FIRST_KEY] });
  const document = LoadoutsDocument();
  assert.equal(document.schema, 'ashenspire.studio.loadouts.v1');
  await LoadShippedLoadouts(async () => ({ ok: true, json: async () => document }));
  assert.deepEqual(ListLoadouts().map((row) => row.itemKeys), [[FIRST_KEY]]);
  await LoadShippedLoadouts(async () => ({ ok: false }));
  assert.equal(ListLoadouts().length, 1);
});

test('a channel Studio loads its own bundled loadouts and never fetches the site root', async () =>
{
  fresh();
  const bundled = {
    loadouts: [{ id: 'loadout_channel', name: 'Channel', itemKeys: [FIRST_KEY] }],
  };
  const failingFetch = async () =>
  {
    throw new Error('a channel Studio must not fetch the shipped source file');
  };
  await LoadShippedLoadouts(failingFetch, { fromSource: false, bundled });
  assert.deepEqual(ListLoadouts().map((row) => row.id), ['loadout_channel']);
  assert.equal(LoadoutsLoaded(), true);
  assert.equal(LoadoutsChanged(), false);
});

test('the local editing server still reads the shipped source file', async () =>
{
  fresh();
  const bundled = { loadouts: [{ id: 'loadout_bundled', name: 'Bundled', itemKeys: [] }] };
  const requested = [];
  const sourceFetch = async (path) =>
  {
    requested.push(path);
    return {
      ok: true,
      json: async () => ({ loadouts: [{ id: 'loadout_source', name: 'Source' }] }),
    };
  };
  await LoadShippedLoadouts(sourceFetch, { fromSource: true, bundled });
  assert.deepEqual(requested, ['/games/ashenspire/content/studioLoadouts.json']);
  assert.deepEqual(ListLoadouts().map((row) => row.id), ['loadout_source']);
});

test('changed compares against the loaded shipped list, not timestamps', async () =>
{
  fresh();
  await LoadShippedLoadouts(async () => ({
    ok: true,
    json: async () => ({ loadouts: [{ id: 'loadout_a', name: 'A', itemKeys: [FIRST_KEY] }] }),
  }));
  assert.equal(LoadoutsChanged(), false);
  AddItemsToLoadout('loadout_a', [SECOND_KEY]);
  assert.equal(LoadoutsChanged(), true);
  RemoveItemsFromLoadout('loadout_a', [SECOND_KEY]);
  assert.equal(LoadoutsChanged(), false);
});

test('merge replaces loadouts by id, appends new ones and skips the undo hook', () =>
{
  fresh();
  const kept = CreateLoadout({ name: NAME, itemKeys: [FIRST_KEY] });
  let undoPoints = 0;
  SetLoadoutBeforeChange(() => undoPoints++);
  const merged = MergeLoadouts([
    { ...kept, itemKeys: [SECOND_KEY] },
    { id: 'loadout_imported', name: NAME, itemKeys: [THIRD_KEY] },
    null,
  ]);
  assert.equal(merged, 2);
  assert.equal(undoPoints, 0);
  assert.deepEqual(GetLoadout(kept.id).itemKeys, [SECOND_KEY]);
  assert.deepEqual(GetLoadout('loadout_imported').itemKeys, [THIRD_KEY]);
  assert.equal(ListLoadouts().length, 2);
});

test('a full bundle carries loadouts out and back in', () =>
{
  const loadouts = [{ id: 'loadout_bundle', name: NAME, itemKeys: [FIRST_KEY] }];
  const bundle = buildStudioBundle({ customDecks: [], loadouts });
  const parsed = parseStudioBundle(JSON.stringify(bundle));
  assert.deepEqual(parsed.loadouts, loadouts);
  assert.deepEqual(parseStudioBundle({ loadouts }).loadouts, loadouts);
  assert.deepEqual(parseStudioBundle({ customDecks: [{ id: 'deck_a' }] }).loadouts, []);
});
