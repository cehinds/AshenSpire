// Which parts a card section shows and in what order (the pencil's model), and that the choice
// is kept: hidden stays hidden after a reload, Reset brings the defaults back.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
await import('../tools/score-studio/studio/cardEdit.js');
const parts = await import('../tools/score-studio/studio/workspace/inspector/sectionParts.js');
const stateModule = await import(
  '../tools/score-studio/studio/workspace/inspector/inspectorState.js'
);
const BASICS = 'E2';
const EFFECTS = 'E3';

test('default parts are listed per section, E2 can be ordered', () =>
{
  assert.equal(parts.PartsAreOrdered(BASICS), true);
  assert.equal(parts.PartsAreOrdered(EFFECTS), false);
  assert.deepEqual(parts.DefaultParts(BASICS).slice(0, 2), ['class', 'school']);
  assert.equal(parts.HasParts('E6'), false);
});

test('rows list the shown parts first, in order, then the hidden ones', () =>
{
  const rows = parts.PartRows(BASICS, ['rarity', 'class']);
  assert.deepEqual(rows.slice(0, 2).map(row => row.id), ['rarity', 'class']);
  assert.equal(rows[0].canUp, false);
  assert.equal(rows[0].canDown, true);
  assert.equal(rows[1].canDown, false);
  assert.equal(rows[2].shown, false);
  assert.equal(rows[2].canUp, false);
});

test('toggling hides a part, or shows it last (ordered) or in place (unordered)', () =>
{
  assert.deepEqual(parts.TogglePart(BASICS, ['class', 'rarity'], 'class'), ['rarity']);
  assert.deepEqual(parts.TogglePart(BASICS, ['rarity'], 'class'), ['rarity', 'class']);
  assert.deepEqual(parts.TogglePart(EFFECTS, ['target', 'points'], 'multiplier'), [
    'target',
    'multiplier',
    'points',
  ]);
});

test('moving swaps a part with its neighbour and stops at the ends', () =>
{
  assert.deepEqual(parts.MovePart(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
  assert.deepEqual(parts.MovePart(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
  assert.deepEqual(parts.MovePart(['a', 'b', 'c'], 'c', 1), ['a', 'b', 'c']);
});

test('the choice is kept, and Reset brings the defaults back', () =>
{
  stateModule.SetShownParts(BASICS, ['rarity']);
  assert.deepEqual(stateModule.ShownParts(BASICS), ['rarity']);
  const saved = JSON.parse(store.get('scoreStudio.workspace.inspector'));
  assert.deepEqual(saved.parts[BASICS], ['rarity']);
  stateModule.ResetShownParts(BASICS);
  assert.deepEqual(stateModule.ShownParts(BASICS), parts.DefaultParts(BASICS));
  assert.equal(parts.IsDefaultParts(BASICS, stateModule.ShownParts(BASICS)), true);
});

test('ids the section no longer has are dropped', () =>
{
  stateModule.SetShownParts(EFFECTS, ['points', 'gone']);
  assert.deepEqual(stateModule.ShownParts(EFFECTS), ['points']);
  stateModule.ResetShownParts(EFFECTS);
});
