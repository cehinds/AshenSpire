// The stock game's hand, turn by turn, equals what the engine dealt before the hand rules list.
import test from 'node:test';
import assert from 'node:assert/strict';
import baselines from './fixtures/profile-hand-rules/stock-baseline.json' with { type: 'json' };
import { ProfileFight, FIGHT } from './helpers/profile-hand-combat.mjs';
import { dispatch } from '../src/engine/combat.js';
import { DrawCards } from '../src/engine/actions/actionCards.js';

const idsOf = pile => pile.map(card => card.instanceId);

function snapshotOf(combat)
{
    return {
        turn: combat.turn,
        hand: idsOf(combat.piles.hand),
        draw: idsOf(combat.piles.draw),
        discard: idsOf(combat.piles.discard),
        exhaust: idsOf(combat.piles.exhaust),
        handMax: combat.handMax,
    };
}

for (const recording of baselines.recordings)
{
    test(recording.name, () =>
    {
        const combat = ProfileFight({ seed: recording.seed });
        const steps = [snapshotOf(combat)];
        for (let turn = 0; turn < baselines.turnsPlayed; turn++)
        {
            dispatch(combat, { type: FIGHT.intents.endTurn });
            steps.push(snapshotOf(combat));
        }
        DrawCards(combat, baselines.extraDraw);
        steps.push(snapshotOf(combat));
        assert.deepEqual(steps, recording.steps);
    });
}
