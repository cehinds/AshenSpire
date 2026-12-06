import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import watchConfig from '../tools/score-studio/studio/playDebug/playWatch.json' with {
    type: 'json',
};
import { EvaluateExpression } from '../tools/score-studio/studio/playDebug/watchExpression.js';
import { WatchGroups, WatchTree } from '../tools/score-studio/studio/playDebug/watchTree.js';

// Studio's environment module reads the page address when it loads.
const stored = new Map();
globalThis.location = {
    hostname: 'localhost',
    pathname: '/tools/score-studio/',
};
globalThis.localStorage = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
};
const {
    IsWatchChanged,
    PinExpression,
    PinnedValues,
    ResetWatch,
    SetWatchSnapshot,
    UnpinExpression,
} = await import('../tools/score-studio/studio/playDebug/watchState.js');

const HP = 40;
const BLOCK = 5;
const ENEMY_HP = 20;
const STACKS = 3;

function snapshot(overrides = {})
{
    return {
        turn: 2,
        phase: 'player',
        result: '',
        sides: [
            {
                id: 'me',
                role: 'player',
                name: 'hero',
                hp: HP,
                maxHp: 50,
                block: BLOCK,
                alive: true,
                resources: {
                    mana: 2,
                    maxMana: 3,
                },
                statuses: { sample: STACKS },
            },
            {
                id: 'foe',
                role: 'enemy',
                name: 'rat',
                hp: ENEMY_HP,
                maxHp: ENEMY_HP,
                block: 0,
                alive: true,
                resources: {},
                statuses: {},
                intent: {
                    kind: 'attack',
                    damage: 6,
                },
            },
        ],
        piles: {
            draw: ['a', 'b'],
            hand: ['c'],
            discard: [],
            exhaust: [],
        },
        ...overrides,
    };
}

test.beforeEach(() => ResetWatch());

test('the tree names every fighter by id and the piles by name', () =>
{
    const tree = WatchTree(snapshot());
    assert.equal(tree.me.hp, HP);
    assert.equal(tree.me.mana, 2);
    assert.equal(tree.me.statuses.sample, STACKS);
    assert.equal(tree.foe.intent.damage, 6);
    assert.equal(tree.piles.hand.count, 1);
    assert.deepEqual(tree.piles.draw.names, ['a', 'b']);
    assert.equal(tree.turn, 2);
});

test('expressions add fields and numbers', () =>
{
    const tree = WatchTree(snapshot());
    assert.deepEqual(EvaluateExpression('me.hp + me.block', tree), {
        ok: true,
        value: HP + BLOCK,
    });
    assert.equal(EvaluateExpression('(foe.hp - 5) * 2', tree).value, (ENEMY_HP - BLOCK) * 2);
    assert.equal(EvaluateExpression('-me.block + 1', tree).value, 1 - BLOCK);
    assert.equal(EvaluateExpression('me.statuses.none + 4', tree).value, 4);
    assert.equal(EvaluateExpression('me.hp / 0', tree).ok, false);
});

test('a lone path shows whatever it holds and a missing one is no value', () =>
{
    const tree = WatchTree(snapshot());
    assert.deepEqual(EvaluateExpression('piles.draw.names', tree).value, ['a', 'b']);
    assert.equal(EvaluateExpression('foe.name', tree).value, 'rat');
    assert.equal(EvaluateExpression('nobody.hp', tree).ok, false);
});

test('a typo is an error, never a throw or an eval', () =>
{
    const tree = WatchTree(snapshot());
    ['me.hp +', '(me.hp', 'me.hp )', 'alert(1)', '1 2', '', 'me.hp $ 2'].forEach((text) =>
    {
        assert.equal(EvaluateExpression(text, tree).ok, false, text);
    });
});

test('the groups list the fight, each fighter and the piles', () =>
{
    const groups = WatchGroups(snapshot());
    assert.deepEqual(groups.map((group) => group.id), ['fight', 'me', 'foe', 'piles']);
    const player = groups[1].rows;
    assert.equal(player.find((row) => row.path === 'me.hp').text, '40 / 50');
    assert.ok(player.some((row) => row.path === 'me.mana' && row.text === '2 / 3'));
    assert.ok(!player.some((row) => row.path === 'me.maxMana'));
    assert.ok(player.some((row) => row.path === 'me.statuses.sample'));
    assert.ok(groups[2].rows.some((row) => row.path === 'foe.intent'));
    assert.equal(groups[3].rows[1].path, 'piles.hand.count');
});

test('a changed value is lit until the next snapshot', () =>
{
    SetWatchSnapshot(snapshot());
    SetWatchSnapshot(snapshot());
    assert.equal(IsWatchChanged('me.hp'), false);
    const next = snapshot();
    next.sides[0].hp = HP - 7;
    SetWatchSnapshot(next);
    assert.equal(IsWatchChanged('me.hp'), true);
    assert.equal(IsWatchChanged('me.block'), false);
});

test('a pinned sum follows the fight and marks its change', () =>
{
    SetWatchSnapshot(snapshot());
    assert.equal(PinExpression('me.hp + me.block'), true);
    assert.equal(PinExpression('me.hp + me.block'), false);
    assert.equal(PinnedValues()[0].text, String(HP + BLOCK));
    const next = snapshot();
    next.sides[0].block = 0;
    SetWatchSnapshot(next);
    assert.deepEqual(
        PinnedValues().map((pin) => [pin.text, pin.changed]),
        [[String(HP), true]],
    );
    UnpinExpression('me.hp + me.block');
    assert.equal(PinnedValues().length, 0);
});

test('a pile cut to fit the message still reports its true count', () =>
{
    const posted = Array.from({ length: 40 }, (unused, index) => `test-card-${index}`);
    const full = 50;
    const tree = WatchTree({
        ...snapshot(),
        piles: { draw: [...posted, '...'] },
        pileCounts: { draw: full },
    });
    assert.equal(tree.piles.draw.count, full);
    assert.ok(tree.piles.draw.names.length < full, 'the names list is still cut');
    const group = WatchGroups({
        ...snapshot(),
        piles: { draw: [...posted, '...'] },
        pileCounts: { draw: full },
    }).find((entry) => entry.id === 'piles');
    assert.ok(group.rows[0].text.includes(String(full)));
});

test('Studio reads the pile-count field under the key the game writes it with', () =>
{
    assert.equal(watchConfig.pileCountsKey, protocol.watch.snapshot.piles.countsKey);
});
