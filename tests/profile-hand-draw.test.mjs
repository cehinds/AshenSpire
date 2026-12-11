import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ProfileFight, DeckOf } from './helpers/profile-hand-combat.mjs';
import { turnDrawCount } from '../src/engine/handRules.js';

const FIXTURE_PATH = new URL('./fixtures/profile-hand-rules/draw.json', import.meta.url);
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

function fightWithHand(testCase)
{
    const combat = ProfileFight({
        rows: testCase.rows,
        deck: DeckOf(20),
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
        assert.equal(combat.handMax, 5);
    });
}
