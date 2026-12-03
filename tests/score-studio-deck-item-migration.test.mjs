// Old decks (with item keys) become loadouts at every Studio entry point, through one migration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import deployConfig from '../tools/deploy-lists.json' with { type: 'json' };
import { MigrateDeckItems } from '../tools/score-studio/deckItemMigration.js';
import { MigrateDecksIntoStore } from '../tools/score-studio/studio/deckItemMigrationApply.js';
import { ImportDeckBundle } from '../tools/score-studio/deckActions.js';
import {
  ListLoadouts,
  ReplaceLoadouts,
} from '../tools/score-studio/loadoutStore.js';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/deck-item-migration.json', import.meta.url), 'utf8'),
);
const NOW = '2026-01-01T00:00:00.000Z';

test('the migration makes one loadout per deck with items and strips itemKeys', () =>
{
  const result = MigrateDeckItems(fixture.oldDecks, [], deployConfig, NOW);
  assert.equal(result.addedLoadouts.length, 1);
  assert.equal(result.addedLoadouts[0].id, fixture.expectedLoadoutId);
  assert.deepEqual(result.addedLoadouts[0].itemKeys, fixture.expectedItemKeys);
  assert.equal(result.decks.some((deck) => 'itemKeys' in deck), false);
  assert.equal(fixture.oldDecks[0].itemKeys.length, 2);
});

test('the migration is idempotent: a loadout with the id already is kept', () =>
{
  const first = MigrateDeckItems(fixture.oldDecks, [], deployConfig, NOW);
  const again = MigrateDeckItems(fixture.oldDecks, first.addedLoadouts, deployConfig, NOW);
  assert.deepEqual(again.addedLoadouts, []);
});

test('draft restore, saved decks file and bundle import share the store migration', () =>
{
  ReplaceLoadouts([], { silent: true });
  const decks = MigrateDecksIntoStore(structuredClone(fixture.oldDecks));
  assert.equal(decks.some((deck) => 'itemKeys' in deck), false);
  assert.deepEqual(ListLoadouts().map((row) => row.id), [fixture.expectedLoadoutId]);
  MigrateDecksIntoStore(structuredClone(fixture.oldDecks));
  assert.equal(ListLoadouts().length, 1);
});

test('a deck file import keeps its item keys for the migration', () =>
{
  ReplaceLoadouts([], { silent: true });
  const imported = ImportDeckBundle({ customDecks: [] }, fixture.importedDeckFile);
  assert.deepEqual(imported.deckItemKeys, fixture.importedDeckFile.itemKeys);
  assert.equal('itemKeys' in imported.deck, false);
  MigrateDecksIntoStore([
    {
      ...imported.deck,
      itemKeys: imported.deckItemKeys,
    },
  ]);
  assert.deepEqual(ListLoadouts()[0].itemKeys, fixture.importedDeckFile.itemKeys);
});

test('every entry point runs the shared migration', () =>
{
  for (const path of fixture.entryPointSources)
  {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.ok(source.includes(fixture.migrationCall), path);
  }
});
