import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ApplyCustomOrder,
  ClassPickerRows,
  CreateToolbarView,
  MatchesToolbar,
  MergeVisibleOrder,
  MoveInOrder,
  SortRows,
  ToolbarFilterCount,
  ResetGalleryOf,
} from '../tools/score-studio/studio/galleryToolbarModel.js';

const ACCESSORS = {
  idOf: (row) => row.id,
  nameOf: (row) => row.name,
  classOf: (row) => row.classId,
};
const ROWS = [
  { id: 'c', name: 'Cinder', classId: 'rogue', kind: 'skill' },
  { id: 'a', name: 'Anvil', classId: 'reaver', kind: 'attack' },
  { id: 'b', name: 'Beacon', classId: null, kind: 'skill' },
];

function ids(rows)
{
  return rows.map((row) => row.id);
}

test('a fresh view filters nothing and counts zero', () =>
{
  const view = CreateToolbarView();
  assert.equal(ToolbarFilterCount(view), 0);
  assert.deepEqual(ROWS.filter((row) => MatchesToolbar(view, row)), ROWS);
});

test('class and kind narrow the rows and each counts once', () =>
{
  const view = CreateToolbarView();
  view.classId = 'rogue';
  view.kinds.add('skill');
  assert.deepEqual(ids(ROWS.filter((row) => MatchesToolbar(view, row))), ['c']);
  assert.equal(ToolbarFilterCount(view), 2);
  view.sort = 'name';
  assert.equal(ToolbarFilterCount(view), 3);
});

test('a row without a class counts as classless', () =>
{
  const view = CreateToolbarView();
  view.classId = 'colorless';
  assert.deepEqual(ids(ROWS.filter((row) => MatchesToolbar(view, row))), ['b']);
});

test('the class picker lists All classes, each class and Classless', () =>
{
  const rows = ClassPickerRows(
    [{ id: 'reaver', name: 'Reaver' }],
    { all: 'All classes', classless: 'Classless' },
  );
  assert.deepEqual(rows.map((row) => row.label), ['All classes', 'Reaver', 'Classless']);
});

test('the class picker follows the configured order, custom classes after in registry order', () =>
{
  const registry = ['herald', 'zeal', 'rogue', 'starseer', 'reaver'];
  const rows = ClassPickerRows(
    registry.map((id) => ({ id, name: id })),
    { all: 'All classes', classless: 'Classless' },
  );
  assert.deepEqual(
    rows.map((row) => row.label),
    ['All classes', 'starseer', 'reaver', 'rogue', 'herald', 'zeal', 'Classless'],
  );
});

test('name and class sort a copy; custom keeps the saved order and appends the rest', () =>
{
  const view = CreateToolbarView();
  view.sort = 'name';
  assert.deepEqual(ids(SortRows(view, ROWS, ACCESSORS, [])), ['a', 'b', 'c']);
  view.sort = 'class';
  assert.deepEqual(ids(SortRows(view, ROWS, ACCESSORS, [])), ['b', 'a', 'c']);
  assert.deepEqual(ids(ROWS), ['c', 'a', 'b']);
  view.sort = 'custom';
  assert.deepEqual(ids(SortRows(view, ROWS, ACCESSORS, ['b', 'c'])), ['b', 'c', 'a']);
  assert.equal(ApplyCustomOrder(ROWS, [], ACCESSORS.idOf), ROWS);
});

test('a reorder while filtered keeps the hidden ids where they were', () =>
{
  const full = ['a', 'x', 'b', 'y', 'c'];
  const shownNow = ['a', 'b', 'c'];
  const reordered = MoveInOrder(shownNow, ['c'], 'a');
  assert.deepEqual(MergeVisibleOrder(full, reordered), ['c', 'x', 'a', 'y', 'b']);
  assert.deepEqual(MergeVisibleOrder(['x'], ['n']), ['x', 'n']);
});

test('moving puts the ids before the target, or last, and keeps their displayed order', () =>
{
  const shown = ['a', 'b', 'c', 'd'];
  assert.deepEqual(MoveInOrder(shown, ['d'], 'b'), ['a', 'd', 'b', 'c']);
  assert.deepEqual(MoveInOrder(shown, ['a', 'b'], null), ['c', 'd', 'a', 'b']);
  assert.deepEqual(MoveInOrder(shown, ['c', 'a'], 'd'), ['b', 'a', 'c', 'd']);
});

test('Clear all filters resets the gallery that owns the content, never a list content', () =>
{
  assert.equal(ResetGalleryOf('all', 'cards'), 'cards');
  assert.equal(ResetGalleryOf('cards', 'cards'), 'cards');
  assert.equal(ResetGalleryOf('items', 'cards'), 'items');
  assert.equal(ResetGalleryOf('decks', 'cards'), 'cards', 'Decks have no controls of their own');
  assert.equal(ResetGalleryOf('loadouts', 'items'), 'items', 'nor do Loadouts');
});
