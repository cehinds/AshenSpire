// The stock game's hand, turn by turn, equals what the engine dealt before the hand rules list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ProfileFight } from './helpers/profile-hand-combat.mjs';
import { dispatch } from '../src/engine/combat.js';
import { DrawCards } from '../src/engine/actions/actionCards.js';

const BASELINE_PATH = new URL('./fixtures/profile-hand-rules/stock-baseline.json', import.meta.url);
const baselines = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
const TURNS_PLAYED = 6;
const EXTRA_DRAW = 3;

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

for (const baseline of baselines)
{
    test(`the stock hand matches its recorded turns (seed ${baseline.seed})`, () =>
    {
        const combat = ProfileFight({ seed: baseline.seed });
        const steps = [snapshotOf(combat)];
        for (let turn = 0; turn < TURNS_PLAYED; turn++)
        {
            dispatch(combat, { type: 'endTurn' });
            steps.push(snapshotOf(combat));
        }
        DrawCards(combat, EXTRA_DRAW);
        steps.push(snapshotOf(combat));
        assert.deepEqual(steps, baseline.steps);
    });
}
