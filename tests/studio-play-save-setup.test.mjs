// Save as Fight setup: the record a described fight becomes is a valid Fight setup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MergeSetups } from '../src/dev/fightSetup.js';
import { FightSetupOf } from '../tools/score-studio/studio/playDebug/bossSetup.js';

const FIRST = 0;

function description()
{
    return {
        classId: 'test-class',
        pools: {
            maxHp: 40,
            maxMana: 5,
            maxStamina: 6,
        },
        statuses: [{ status: 'test-status', stacks: 2 }],
        deck: [
            { card: 'test-card-a', count: 3 },
            { card: 'test-card-b', count: 2 },
        ],
        hand: ['test-card-a', 'test-card-b'],
        enemies: [
            {
                enemy: 'test-boss',
                hp: 12,
                maxHp: 30,
                statuses: [{ status: 'test-debuff', stacks: 1 }],
            },
            {
                enemy: 'test-minion',
                hp: 8,
                maxHp: 8,
                statuses: [],
            },
        ],
        rules: {
            combatVersion: 2,
            reactionVersion: 1,
        },
    };
}

const RECORDING = {
    seed: 'abc',
    params: {
        shotLayeredScene: 'test-scene',
        shotTime: 'dusk',
    },
};

test('the fight becomes a setup with its class, deck, hand, pools, enemies and what they hold', () =>
{
    const setup = FightSetupOf(description(), RECORDING, 'fight_x', 'Saved');
    assert.equal(setup.id, 'fight_x');
    assert.equal(setup.player.class, 'test-class');
    assert.deepEqual(setup.player.deck, description().deck);
    assert.deepEqual(setup.player.startingHand, description().hand);
    assert.equal(setup.player.maxHp, 40);
    assert.deepEqual(setup.player.statuses, [{ status: 'test-status', stacks: 2 }]);
    assert.deepEqual(setup.enemies, [
        { enemy: 'test-boss', count: 1, hp: 12 },
        { enemy: 'test-minion', count: 1 },
    ], 'a wounded enemy keeps its HP, a whole one does not');
    assert.deepEqual(setup.enemyStatuses, [{ status: 'test-debuff', stacks: 1 }]);
    assert.deepEqual(setup.battlefield, { scene: 'test-scene', time: 'dusk' });
    assert.deepEqual(setup.seed, { mode: 'fixed', value: 'abc' });
    assert.deepEqual(setup.rules, { combatVersion: 2, reactionVersion: 1 });
});

test('a version the setup does not know and an empty scene are left out', () =>
{
    const odd = description();
    odd.rules = {
        combatVersion: 9,
        reactionVersion: null,
    };
    odd.statuses = [];
    odd.hand = [];
    const setup = FightSetupOf(odd, {
        seed: 7,
        params: {},
    }, 'fight_y', 'Saved');
    assert.equal(setup.rules, undefined);
    assert.equal(setup.battlefield, undefined);
    assert.equal(setup.player.statuses, undefined);
    assert.equal(setup.player.startingHand, undefined);
    assert.equal(setup.seed.value, '7');
});

test('the record is accepted by the Fight setups list and replaces nothing', () =>
{
    const existing = [];
    const result = MergeSetups(existing, [FightSetupOf(description(), RECORDING, 'fight_x', 'Saved')]);
    assert.deepEqual(result.problems, []);
    assert.equal(result.added, 1);
    assert.equal(existing[FIRST].id, 'fight_x');
});
