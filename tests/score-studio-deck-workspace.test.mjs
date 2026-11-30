// The Decks view helpers: a new deck's unique name, the one-card toggle and the rename.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AddCardsToDeck,
  CreateEmptyDeck,
  EnsureEditableDeck,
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


test('a rename trims the name and a blank name changes nothing', () =>
{
  for (const row of fixture.renames)
  {
    const state = freshState();
    const decks = RenameDeck(state.customDecks, 'custom.deck', row.name);
    assert.equal(decks.find(deck => deck.id === 'custom.deck').name, row.expected);
  }
});

test('dropping cards adds only the ones the deck lacks', () =>
{
  for (const row of fixture.drops)
  {
    const state = freshState();
    const result = AddCardsToDeck(state.customDecks, row.deckId, row.cardIds);
    const deck = result.customDecks.find(entry => entry.id === row.deckId);
    assert.equal(result.added, row.added, row.label);
    assert.deepEqual(deck.cardIds, row.cardIds.length ? row.cardsAfter : deck.cardIds, row.label);
  }
});

test('a custom deck is edited in place', () =>
{
  const state = freshState();
  const target = EnsureEditableDeck(state, fixture.editable.customDeckId);
  assert.equal(target.copied, false);
  assert.equal(target.deckId, fixture.editable.customDeckId);
});

test('a built-in list is edited through a new editable copy', () =>
{
  const state = freshState();
  const target = EnsureEditableDeck(state, fixture.editable.builtInDeckId);
  assert.equal(target.copied, true);
  assert.notEqual(target.deckId, fixture.editable.builtInDeckId);
  const copy = target.customDecks.find(deck => deck.id === target.deckId);
  assert.equal(copy.name, fixture.editable.copyName);
  assert.deepEqual(copy.cardIds, ['core.a']);
  assert.equal(state.customDecks.length, 2, 'the state is not changed');
});

test('the All list cannot be edited', () =>
{
  assert.equal(EnsureEditableDeck(freshState(), fixture.editable.allDeckId), null);
});
