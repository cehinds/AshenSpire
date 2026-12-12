import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/profile-hand-rules/draw.json' with { type: 'json' };
import { ProfileFight, DeckOf } from './helpers/profile-hand-combat.mjs';
import { turnDrawCount } from '../src/engine/handRules.js';

function fightWithHand(testCase)
{
    const combat = ProfileFight({
        rows: testCase.rows,
        deck: DeckOf(fixture.deckSize),
        drawPerTurn: fixture.drawStat,
        attributes: fixture.attributes,
    });
    combat.piles.draw.push(...combat.piles.hand.splice(0));
    combat.piles.hand = combat.piles.draw.splice(0, testCase.handSize);
    combat.turn = testCase.turn;
    return combat;
}

for (const testCase of fixture.cases)
{
    test(testCase.name, () =>
    {
        const combat = fightWithHand(testCase);
        assert.equal(turnDrawCount(combat), testCase.expectedDraw);
        assert.equal(combat.handMax, fixture.handMax);
    });
}
