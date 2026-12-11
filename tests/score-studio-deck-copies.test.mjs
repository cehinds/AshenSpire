// Deck copy counts: re-adding a removed card, copying a deck and the copies stepper.
import './helpers/studioStorageGlobal.mjs';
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
import {
    copyDeckList,
    initDeckListPanel,
} from '../tools/score-studio/deckListPanel.js';
import { deckCatalogOptions } from '../tools/score-studio/deckCatalog.js';
import { DeckSelectionHandlers } from '../tools/score-studio/deckSelectionHandlers.js';
import { withKitDom } from './helpers/dom.mjs';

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

function panelOver(dom, decks)
{
    const state = {
        cards: fixture.cards,
        items: [],
        customDecks: decks,
        selectedCardId: null,
    };
    const panel = initDeckListPanel({
        document: dom.document,
        state,
        pushHistory() {},
        mutateDeck(id, change)
        {
            state.customDecks = change(state.customDecks, id);
            return id;
        },
    });
    return {
        state,
        panel,
    };
}

test(fixture.names.stepper, () => withKitDom((dom) =>
{
    const { state, panel } = panelOver(dom, decksFresh());
    const rowOf = () => panel.element.querySelector(`[data-deck-card-id="${cardId}"]`);
    const steps = () => rowOf().querySelectorAll('.deck-member-step');
    steps()[1].click();
    assert.equal(CopiesOf(deckOf(state.customDecks, deckId), cardId), fixture.stepper.afterMore);
    steps()[0].click();
    steps()[0].click();
    assert.equal(CopiesOf(deckOf(state.customDecks, deckId), cardId), fixture.stepper.afterFewer);
}));

test(fixture.names.log, () =>
{
    const state = {
        cards: fixture.cards,
        customDecks: decksFresh(),
    };
    const toasts = [];
    const handlers = new DeckSelectionHandlers({
        ctx: {
            mutateDeck(id, change)
            {
                state.customDecks = change(state.customDecks, id);
                return id;
            },
            toast: (text) => toasts.push(text),
        },
        state,
        checked: new Set(fixture.cards.map((card) => card.id)),
        getDeck: () => deckOf(state.customDecks, deckId),
        shownIds: () => [],
        refresh() {},
    });
    handlers.run('duplicate');
    assert.deepEqual(toasts, [fixture.logText]);
});

test(fixture.names.classList, () =>
{
    const state = {
        cards: [],
        items: [],
        customDecks: [],
        customClasses: fixture.classList.customClasses,
        characterOverrides: fixture.classList.characterOverrides,
    };
    const names = deckCatalogOptions(state)
        .filter((row) => row.kind === fixture.classList.kind)
        .map((row) => row.id);
    assert.deepEqual(names, fixture.classList.expected);
});
