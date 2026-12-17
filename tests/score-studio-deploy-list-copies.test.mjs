// Removing a card from a deck in Deploy & Lists drops its copy count with it, so adding the card
// back deploys one copy, not the old count.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location ??= { hostname: 'localhost', search: '' };
globalThis.localStorage ??= {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};

const { DecksWithoutCard } = await import('../tools/score-studio/studio/deployListsSource.js');

const DECK_ID = 'deck-copies';
const OTHER_DECK_ID = 'other-deck';
const KEPT_CARD = 'kept-card';
const REMOVED_CARD = 'removed-card';
const KEPT_COPIES = 2;
const REMOVED_COPIES = 3;

function deckWithCopies(id)
{
  return {
    id,
    name: id,
    cardIds: [
      KEPT_CARD,
      REMOVED_CARD,
    ],
    copies: {
      [KEPT_CARD]: KEPT_COPIES,
      [REMOVED_CARD]: REMOVED_COPIES,
    },
  };
}

test('removing a deck card in Deploy & Lists drops its copy count', () =>
{
  const decks = [
    deckWithCopies(DECK_ID),
    deckWithCopies(OTHER_DECK_ID),
  ];
  const [edited, other] = DecksWithoutCard(decks, DECK_ID, REMOVED_CARD);
  assert.deepEqual(edited.cardIds, [KEPT_CARD]);
  assert.deepEqual(edited.copies, { [KEPT_CARD]: KEPT_COPIES });
  assert.deepEqual(other, deckWithCopies(OTHER_DECK_ID), 'other decks keep their copies');
});
