// Save as Fight setup: the record a described fight becomes is a valid Fight setup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MergeSetups } from '../src/dev/fightSetup.js';
import { FightSetupOf } from '../tools/score-studio/studio/playDebug/bossSetup.js';
import { ApplyEnemyHp, FightSetupPlan } from '../src/dev/fightSetup.js';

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

test(
    'the fight becomes a setup with its class, deck, hand, pools, enemies and what they '
        + 'hold',
    () =>
    {
        const setup = FightSetupOf(description(), RECORDING, 'fight_x', 'Saved');
        assert.equal(setup.id, 'fight_x');
        assert.equal(setup.player.class, 'test-class');
        assert.deepEqual(setup.player.deck, description().deck);
        assert.deepEqual(setup.player.startingHand, description().hand);
        assert.equal(setup.player.maxHp, 40);
        assert.deepEqual(setup.player.statusTotals, [{ status: 'test-status', stacks: 2 }]);
        assert.deepEqual(setup.enemies, [
            {
                enemy: 'test-boss',
                count: 1,
                hp: 12,
                maxHp: 30,
                statuses: [{ status: 'test-debuff', stacks: 1 }],
            },
            {
                enemy: 'test-minion',
                count: 1,
                statuses: [],
            },
        ], 'a wounded enemy keeps its HP, a whole one does not');
        assert.equal(setup.enemyStatuses, undefined, 'the setup-wide list is never written');
        assert.deepEqual(setup.battlefield, { scene: 'test-scene', time: 'dusk' });
        assert.deepEqual(setup.seed, { mode: 'fixed', value: 'abc' });
        assert.deepEqual(setup.rules, { combatVersion: 2, reactionVersion: 1 });
    },
);

test('a version the setup does not know and an empty scene are left out', () =>
{
    const odd = description();
    odd.rules = {
        combatVersion: 9,
        reactionVersion: null,
    };
    odd.statuses = [];
    odd.hand = [];
    const setup = FightSetupOf(
        odd,
        {
            seed: 7,
            params: {},
        },
        'fight_y',
        'Saved',
    );
    assert.equal(setup.rules, undefined);
    assert.equal(setup.battlefield, undefined);
    assert.deepEqual(setup.player.statusTotals, []);
    assert.equal(setup.player.statuses, undefined);
    assert.deepEqual(setup.player.startingHand, []);
    assert.equal(setup.seed.value, '7');
});

test('the record is accepted by the Fight setups list and replaces nothing', () =>
{
    const existing = [];
    const result = MergeSetups(existing, [
        FightSetupOf(description(), RECORDING, 'fight_x', 'Saved'),
    ]);
    assert.deepEqual(result.problems, []);
    assert.equal(result.added, 1);
    assert.equal(existing[FIRST].id, 'fight_x');
});

test(
    'a full-health enemy whose HP its sheet never rolls saves with that HP and reloads at '
        + 'it',
    () =>
    {
        const FULL_HP = 200;
        const full = description();
        full.enemies = [
            {
                enemy: 'test-minion',
                hp: FULL_HP,
                maxHp: FULL_HP,
                sheetHp: [10, 12],
                statuses: [],
            },
            {
                enemy: 'test-minion',
                hp: 11,
                maxHp: 11,
                sheetHp: [10, 12],
                statuses: [],
            },
        ];
        const setup = FightSetupOf(full, RECORDING, 'fight_x', 'Saved');
        assert.equal(setup.enemies[0].hp, FULL_HP);
        assert.equal(setup.enemies[1].hp, undefined, 'an enemy at a rolled HP keeps the default');
        const plan = FightSetupPlan(setup);
        assert.equal(plan.enemyHp[0], FULL_HP, 'it reloads at that HP');
    },
);

test('statuses are saved per enemy and reload on the enemy that held them', () =>
{
    const two = description();
    two.enemies = [
        {
            enemy: 'test-minion',
            hp: 8,
            maxHp: 8,
            statuses: [{ status: 'test-debuff', stacks: 2 }],
        },
        {
            enemy: 'test-minion',
            hp: 8,
            maxHp: 8,
            statuses: [],
        },
        {
            enemy: 'test-minion',
            hp: 8,
            maxHp: 8,
            statuses: [{ status: 'test-other', stacks: 1 }],
        },
    ];
    const setup = FightSetupOf(two, RECORDING, 'fight_x', 'Saved');
    const plan = FightSetupPlan(setup);
    assert.deepEqual(plan.enemyStatusRows, [
        [{ status: 'test-debuff', stacks: 2 }],
        [],
        [{ status: 'test-other', stacks: 1 }],
    ]);
    assert.deepEqual(plan.enemyStatuses, [], 'nothing reaches every enemy');
});

test('an old setup with enemyStatuses still gives them to every enemy', () =>
{
    const old = FightSetupOf(description(), RECORDING, 'fight_x', 'Saved');
    old.enemyStatuses = [{ status: 'test-debuff', stacks: 1 }];
    const plan = FightSetupPlan(old);
    assert.deepEqual(plan.enemyStatuses, [{ status: 'test-debuff', stacks: 1 }]);
});

test('a back-row enemy is saved with its row and reloads in it', () =>
{
    const rows = description();
    rows.enemies = [
        {
            enemy: 'test-minion',
            row: 'back',
            hp: 8,
            maxHp: 8,
            statuses: [],
        },
        {
            enemy: 'test-minion',
            row: null,
            hp: 8,
            maxHp: 8,
            statuses: [],
        },
    ];
    const setup = FightSetupOf(rows, RECORDING, 'fight_x', 'Saved');
    assert.equal(setup.enemies[0].row, 'back');
    assert.equal(setup.enemies[1].row, undefined, 'no saved row leaves the default to the game');
    assert.deepEqual(FightSetupPlan(setup).rows, ['back', undefined]);
});

test('a wounded enemy saves its most too and reloads at 12 of 30', () =>
{
    const setup = FightSetupOf(description(), RECORDING, 'fight_x', 'Saved');
    const plan = FightSetupPlan(setup);
    const enemies = [
        { hp: 30, maxHp: 30 },
        { hp: 8, maxHp: 8 },
    ];
    ApplyEnemyHp(enemies, plan.enemyHp, plan.enemyMaxHp);
    assert.deepEqual(enemies[FIRST], { hp: 12, maxHp: 30 });
    assert.deepEqual(enemies[1], { hp: 8, maxHp: 8 }, 'an enemy with none saved keeps its own');
});

test('an old setup with only hp still sets the most to it', () =>
{
    const enemies = [{ hp: 30, maxHp: 30 }];
    ApplyEnemyHp(enemies, [12]);
    assert.deepEqual(enemies[FIRST], { hp: 12, maxHp: 12 });
});

test('an empty hand round-trips: saved as [] and loaded as a pose of no cards', () =>
{
    const empty = description();
    empty.hand = [];
    const setup = FightSetupOf(
        empty,
        {
            seed: 7,
            params: {},
        },
        'fight_z',
        'Saved',
    );
    const saved = JSON.parse(JSON.stringify(setup));
    assert.deepEqual(saved.player.startingHand, []);
    assert.equal(FightSetupPlan(saved).params.shotCards, '');
    const absent = JSON.parse(JSON.stringify(saved));
    delete absent.player.startingHand;
    assert.equal('shotCards' in FightSetupPlan(absent).params, false);
});
