// Composed effects authored only from blocks (if/else, for each, repeat, chance, choose one,
// nested), played in a headless fight. Every card, hand and number comes from the fixture JSON.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatch } from '../src/engine/combat.js';
import { CardRef, StartFixtureFight } from './combatRulesHarness.mjs';
import fixture from './fixtures/effect-compose.json' with { type: 'json' };

const FIRST = 0;

function playCard(combat, play, index)
{
    const instance = CardRef(play.card, index);
    combat.piles.hand.push(instance);
    dispatch(combat, {
        type: fixture.commands.play,
        cardInstanceId: instance.instanceId,
        choice: play.choice,
    });
}

for (const row of fixture.cases)
{
    test(row.name, () =>
    {
        const filler = (row.hand ?? []).map(() => fixture.smashId);
        const combat = StartFixtureFight(fixture, filler, []);
        row.plays.forEach((play, index) => playCard(combat, play, index));
        assert.equal(combat.player.block ?? FIRST, row.block);
    });
}
