import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import {
  ClearTileActionHandlers,
  DecorateTile,
  MarkTile,
  RunTileAction,
  SetTileActionHandler,
  SetTileSelectionProvider,
  SyncAllTileChecks,
  SyncTileChecks,
  TileMenuActionNames,
  TileMenuItems,
} from '../tools/score-studio/studio/kit/tileActions.js';
import { TileMenuKinds } from '../tools/score-studio/studio/workspace/kinds/kindViews.js';

const config = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/kit/tileActions.json', import.meta.url),
  'utf8',
));
const kindMenus = TileMenuKinds();
const TILE_ID = 'fixture.cardA';
const OTHER_ID = 'core.guard';

function namesFromJson(kind)
{
  return kindMenus[kind].entries.filter((name) => name !== config.separator);
}

test('every kind offers the entries its kind file lists, in order', () =>
{
  for (const kind of Object.keys(kindMenus))
  {
    assert.deepEqual(TileMenuActionNames(kind), namesFromJson(kind), kind);
  }
});

test('cards add to a deck, items to a loadout, lists toggle local deploy', () =>
{
  assert.ok(TileMenuActionNames('card').includes('addToDeck'));
  assert.ok(TileMenuActionNames('item').includes('addToLoadout'));
  assert.ok(TileMenuActionNames('deck').includes('toggleLocalDeploy'));
  assert.ok(TileMenuActionNames('loadout').includes('toggleLocalDeploy'));
  assert.equal(TileMenuActionNames('card').includes('toggleLocalDeploy'), false);
});

test('Delete is the last entry, marked dangerous, and separators keep the JSON places', () =>
{
  const items = TileMenuItems('deck');
  assert.equal(items.at(-1).id, 'delete');
  assert.equal(items.at(-1).danger, true);
  const separatorSlots = items.flatMap((item, at) => (item.separator ? [at] : []));
  const jsonSlots = kindMenus.deck.entries.flatMap(
    (name, at) => (name === config.separator ? [at] : []),
  );
  assert.deepEqual(separatorSlots, jsonSlots);
});

test('an unknown kind falls back to the default kind', () =>
{
  assert.deepEqual(
    TileMenuActionNames('nothing'),
    TileMenuActionNames(config.defaultKind),
  );
});

test('handlers run by name, an action without one does nothing and a hook can be set', () =>
{
  ClearTileActionHandlers();
  assert.equal(RunTileAction('toggleLocalDeploy', { id: 'a' }), undefined);
  const seen = [];
  SetTileActionHandler('toggleLocalDeploy', (payload) => seen.push(payload.id));
  RunTileAction('toggleLocalDeploy', { id: 'a' });
  assert.deepEqual(seen, ['a']);
  ClearTileActionHandlers();
});

test('a decorated tile gets one checkbox and one button and follows the selection', () =>
  withKitDom((dom) =>
  {
    const chosen = new Set();
    SetTileSelectionProvider('card', {
      isSelected: (id) => chosen.has(id),
      setSelected: (id, checked) => (checked ? chosen.add(id) : chosen.delete(id)),
      count: () => chosen.size,
      selectedIds: () => [...chosen],
    });
    const grid = document.createElement('div');
    const tile = document.createElement('div');
    grid.append(tile);
    DecorateTile(tile, { kind: 'card', id: TILE_ID, name: 'Strike' });
    DecorateTile(tile, { kind: 'card', id: TILE_ID, name: 'Strike' });
    assert.equal(tile.querySelectorAll(`.${config.classes.check}`).length, 1);
    assert.equal(tile.querySelectorAll(`.${config.classes.more}`).length, 1);
    const box = tile.querySelector(`.${config.classes.check}`);
    box.checked = true;
    box.dispatchEvent(new dom.Event('change'));
    assert.deepEqual([...chosen], [TILE_ID]);
    SyncTileChecks(grid, 'card');
    assert.equal(grid.classList.contains(config.classes.selecting), true);
    assert.equal(tile.classList.contains(config.classes.checked), true);
    chosen.delete(TILE_ID);
    chosen.add(OTHER_ID);
    SyncTileChecks(grid, 'card');
    assert.equal(box.checked, false);
  }));

test('a marked pane row is a draggable drop target with no checkbox or menu button', () =>
  withKitDom(() =>
  {
    const row = document.createElement('div');
    MarkTile(row, { kind: 'deck', id: 'deck_a', name: 'Deck A', mergeOnly: true });
    assert.equal(row.dataset[config.attributes.kind], 'deck');
    assert.equal(row.dataset[config.attributes.id], 'deck_a');
    assert.equal(row.dataset[config.attributes.name], 'Deck A');
    assert.equal(Boolean(row.dataset[config.attributes.mergeOnly]), true);
    assert.equal(row.draggable, true);
    assert.equal(row.querySelector(`.${config.classes.check}`), null);
    assert.equal(row.querySelector(`.${config.classes.more}`), null);
  }));

test('SyncAllTileChecks refreshes every grid that holds the kind, not just the first', () =>
  withKitDom(() =>
  {
    const chosen = new Set([TILE_ID]);
    SetTileSelectionProvider('item', {
      isSelected: (id) => chosen.has(id),
      setSelected: () => {},
      count: () => chosen.size,
      selectedIds: () => [...chosen],
    });
    const root = document.createElement('div');
    const grids = [document.createElement('div'), document.createElement('div')];
    const boxes = grids.map((grid) =>
    {
      const tile = document.createElement('div');
      grid.append(tile);
      root.append(grid);
      DecorateTile(tile, { kind: 'item', id: TILE_ID, name: 'Sword' });
      return tile.querySelector(`.${config.classes.check}`);
    });
    SyncAllTileChecks(root, 'item');
    assert.deepEqual(boxes.map((box) => box.checked), [true, true]);
    assert.deepEqual(
      grids.map((grid) => grid.classList.contains(config.classes.selecting)),
      [true, true],
    );
  }));
