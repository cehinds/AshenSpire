import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/profile-hand-rules/overdraw.json' with { type: 'json' };
import { ProfileFight, DeckOf } from './helpers/profile-hand-combat.mjs';
import { DrawCards } from '../src/engine/actions/actionCards.js';

function arrangedFight(testCase)
{
    const combat = ProfileFight({
        rows: testCase.rows,
        deck: DeckOf(fixture.deckSize),
    });
    const everyCard = [
        ...combat.piles.hand,
        ...combat.piles.draw,
    ];
    const handCount = testCase.handBefore ?? fixture.handSize;
    combat.piles.hand = everyCard.splice(0, handCount);
    combat.piles.draw = everyCard.splice(0, testCase.drawPileBefore);
    combat.piles.discard = everyCard.splice(0, testCase.discardBefore);
    return combat;
}

for (const testCase of fixture.cases)
{
    test(testCase.name, () =>
    {
        const combat = arrangedFight(testCase);
        DrawCards(combat, testCase.draws);
        assert.deepEqual({
            hand: combat.piles.hand.length,
            draw: combat.piles.draw.length,
            discard: combat.piles.discard.length,
        }, testCase.expected);
    });
}
