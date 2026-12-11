// Deck copy counts: re-adding a removed card, copying a deck and the copies stepper.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/score-studio-deck-copies.json' with { type: 'json' };
import {
    addSelectedCardsToDeck,
    removeSelectedCardsFromDeck,
} from '../tools/score-studio/cardSelection.js';
import {
    CopiesOf,
    SetCopies,
} from '../tools/score-studio/deckCopies.js';
import { copyDeckList } from '../tools/score-studio/deckListPanel.js';

const { deckId, otherDeckId, cardId, otherCardId, steps } = fixture;

function decksFresh()
{
    return structuredClone(fixture.decks);
}

function deckOf(decks, id)
{
    return decks.find((deck) => deck.id === id);
}

test(fixture.names.readd, () =>
{
    const removed = removeSelectedCardsFromDeck(decksFresh(), deckId, [cardId]);
    const added = addSelectedCardsToDeck(removed, deckId, [cardId]);
    assert.equal(CopiesOf(deckOf(added, deckId), cardId), 1);
});

test(fixture.names.keepOthers, () =>
{
    const removed = removeSelectedCardsFromDeck(decksFresh(), deckId, [cardId]);
    assert.equal(deckOf(removed, deckId).copies[otherCardId], 3);
    assert.equal(deckOf(removed, otherDeckId).copies[cardId], 2);
});

test(fixture.names.copyList, () =>
{
    const state = { customDecks: decksFresh() };
    const { deck } = copyDeckList(state, deckId, fixture.copiedName);
    assert.equal(CopiesOf(deck, cardId), 4);
    assert.equal(CopiesOf(deck, otherCardId), 3);
});

test(fixture.names.setCopies, () =>
{
    const up = SetCopies(decksFresh(), deckId, cardId, steps.up);
    assert.equal(CopiesOf(deckOf(up, deckId), cardId), steps.up);
    const floor = SetCopies(decksFresh(), deckId, cardId, steps.floor);
    assert.equal(CopiesOf(deckOf(floor, deckId), cardId), 1);
});

test(fixture.names.setOther, () =>
{
    const decks = SetCopies(decksFresh(), deckId, cardId, steps.down);
    assert.equal(CopiesOf(deckOf(decks, deckId), otherCardId), 3);
    assert.equal(CopiesOf(deckOf(decks, otherDeckId), cardId), 2);
});
