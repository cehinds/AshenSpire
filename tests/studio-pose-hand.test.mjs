// A saved Fight setup names its hand cards inside the deck; loading moves them, never copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PoseHandFromDeck } from '../src/dev/poseHand.js';

const CYCLES = 2;
const HAND = ['test-card-a', 'test-card-a', 'test-card-b'];
const DECK = ['test-card-a', 'test-card-a', 'test-card-a', 'test-card-b', 'test-card-c'];

function combatOf(deckIds)
{
    const instances = deckIds.map((cardId, index) => ({
        cardId,
        instanceId: `deck-${index}`,
        upgraded: false,
    }));
    return {
        piles: {
            draw: instances,
            hand: [],
        },
    };
}

function saved(combat)
{
    return {
        deck: [...combat.piles.draw, ...combat.piles.hand].map((card) => card.cardId),
        hand: combat.piles.hand.map((card) => card.cardId),
    };
}

test('saving and loading twice keeps the card count and the hand', () =>
{
    let setup = {
        deck: DECK,
        hand: HAND,
    };
    for (let cycle = 0; cycle < CYCLES; cycle += 1)
    {
        const combat = combatOf(setup.deck);
        PoseHandFromDeck(combat, setup.hand);
        setup = saved(combat);
        assert.equal(setup.deck.length, DECK.length, 'the deck did not grow');
        assert.deepEqual(setup.hand, HAND, 'the hand matches');
    }
});

test('a hand card moves its deck instance, and a card the deck lacks is made new', () =>
{
    const combat = combatOf(DECK);
    PoseHandFromDeck(combat, ['test-card-b', 'test-card-missing']);
    assert.equal(combat.piles.hand[0].instanceId, 'deck-3');
    assert.equal(combat.piles.hand[1].cardId, 'test-card-missing');
    assert.equal(combat.piles.draw.length, DECK.length - 1);
});
