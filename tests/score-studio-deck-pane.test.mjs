// The Decks pane tiles, menu actions, ordering, selection edits and rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DeckCostCurve } from '../tools/score-studio/deckTiles.js';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/score-studio-deck-pane.json', import.meta.url), 'utf8'),
);

function freshState()
{
  return structuredClone(fixture.state);
}

function deckOf(state, deckId)
{
  return state.customDecks.find(deck => deck.id === deckId);
}

test('the cost curve counts the deck cards by SP and folds the high costs into the last bar', () =>
{
  const state = freshState();
  const deck = deckOf(state, fixture.curve.deckId);
  assert.deepEqual(DeckCostCurve(state.cards, deck, fixture.curve.buckets), fixture.curve.expected);
});
