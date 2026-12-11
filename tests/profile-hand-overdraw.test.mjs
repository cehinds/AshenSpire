import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ProfileFight, DeckOf } from './helpers/profile-hand-combat.mjs';
import { DrawCards } from '../src/engine/actions/actionCards.js';

const FIXTURE_PATH = new URL('./fixtures/profile-hand-rules/overdraw.json', import.meta.url);
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const HAND_SIZE = 3;

function arrangedFight(testCase)
{
    const combat = ProfileFight({
        rows: testCase.rows,
        deck: DeckOf(20),
    });
    const everyCard = [
        ...combat.piles.hand,
        ...combat.piles.draw,
    ];
    const handCount = testCase.handBefore ?? HAND_SIZE;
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
