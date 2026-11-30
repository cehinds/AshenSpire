// The Decks view helpers: a new deck's unique name, the one-card toggle and the rename.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CreateEmptyDeck,
  RenameDeck,
  ToggleCardInDeck,
  UniqueDeckName,
} from '../tools/score-studio/deckWorkspace.js';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/score-studio-deck-workspace.json', import.meta.url), 'utf8'),
);
const baseName = 'New deck';

function freshState()
{
  return structuredClone(fixture.state);
}

test('a new deck name takes the lowest free number', () =>
{
  for (const row of fixture.uniqueNames)
  {
    const decks = row.taken.map(name => ({ name }));
    assert.equal(UniqueDeckName(decks, baseName), row.expected);
  }
});

test('creating an empty deck adds it with a name no deck has', () =>
{
  const state = freshState();
  const created = CreateEmptyDeck(state);
  assert.equal(created.deck.name, 'New deck 2');
  assert.deepEqual(created.deck.cardIds, []);
  assert.equal(created.customDecks.length, state.customDecks.length + 1);
  assert.equal(created.customDecks.at(-1), created.deck);
  assert.equal(state.customDecks.length, 2, 'the state is not changed');
});

test('the toggle adds or removes only the one card', () =>
{
  for (const row of fixture.toggles)
  {
    const state = freshState();
    const result = ToggleCardInDeck(state, row.deckId, row.cardId);
    const deck = result.customDecks.find(entry => entry.id === row.deckId);
    assert.equal(result.added, row.added, row.label);
    assert.deepEqual(deck.cardIds, row.cardIds, row.label);
    const other = result.customDecks.find(entry => entry.id === fixture.readOnlyDeckId);
    assert.deepEqual(other.cardIds, ['core.a'], 'other decks keep their cards');
  }
});

test('a subclass list refuses the toggle', () =>
{
  assert.throws(() => ToggleCardInDeck(freshState(), fixture.readOnlyDeckId, 'core.b'));
});

test('a rename trims the name and a blank name changes nothing', () =>
{
  for (const row of fixture.renames)
  {
    const state = freshState();
    const decks = RenameDeck(state.customDecks, 'custom.deck', row.name);
    assert.equal(decks.find(deck => deck.id === 'custom.deck').name, row.expected);
  }
});
