// Debug actions through the engine: each is one debugAction command made of the engine's own
// opcodes and zone moves, so a seeded fight with the same commands is the same fight again.
import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../src/engine/debugActions.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import { RevertOf } from '../src/engine/debugActions.js';
import { serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { ashenBlightBonuses, chooseAshenBlightFeat, payAshenBlight } from '../src/engine/ashenBlight.js';

const SEED = 11;
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const EXPANSION_VERSION = 2;
const FIRST = 0;
const LOW_HP = 3;
const TYPE = registry.intentType;

function seededFight()
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [ENEMY_ID],
    });
}

function act(combat, action, args = {})
{
    return dispatch(combat, {
        type: TYPE,
        action,
        args,
    });
}

function whereIs(combat, instanceId)
{
    return Object.entries(combat.piles)
        .find(([, pile]) => pile.some((card) => card.instanceId === instanceId))?.[FIRST];
}

test('every action in the registry names steps and a revert that is itself an action', () =>
{
    Object.entries(registry.actions).forEach(([id, spec]) =>
    {
        assert.ok(Array.isArray(spec.steps) && spec.steps.length > 0, id);
        if (spec.revert)
        {
            assert.ok(registry.actions[spec.revert.action], `${id} revert`);
        }
    });
});

test('set HP lowers and raises an enemy to the HP asked', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    const full = enemy.maxHp;
    act(combat, 'setHp', {
        targetId: enemy.id,
        value: LOW_HP,
    });
    assert.equal(enemy.hp, LOW_HP);
    act(combat, 'setHp', {
        targetId: enemy.id,
        value: full,
    });
    assert.equal(enemy.hp, full);
});

test('set HP on the player works too', () =>
{
    const combat = seededFight();
    act(combat, 'setHp', {
        targetId: combat.player.id,
        value: LOW_HP,
    });
    assert.equal(combat.player.hp, LOW_HP);
});

test('add and remove a status', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    act(combat, 'addStatus', {
        targetId: enemy.id,
        status: 'burn',
        stacks: 2,
    });
    assert.ok(enemy.statuses.burn?.stacks >= 1);
    act(combat, 'removeStatus', {
        targetId: enemy.id,
        status: 'burn',
    });
    assert.ok(!enemy.statuses.burn);
});

test('kill ends a one-enemy fight and Win fight does the same', () =>
{
    const killed = seededFight();
    act(killed, 'kill', { targetId: killed.enemies[FIRST].id });
    assert.equal(killed.enemies[FIRST].alive, false);
    assert.ok(killed.result);
    const won = seededFight();
    act(won, 'winFight');
    assert.ok(won.result);
});

test('Lose fight ends the fight with the player down', () =>
{
    const combat = seededFight();
    act(combat, 'loseFight');
    assert.ok(combat.result);
    assert.ok(combat.player.hp <= 0);
});

test('card actions move, copy and upgrade a card in hand', () =>
{
    const combat = seededFight();
    const [first, second, third] = combat.piles.hand;
    act(combat, 'discardCard', { cardInstanceId: first.instanceId });
    assert.equal(whereIs(combat, first.instanceId), 'discard');
    act(combat, 'exhaustCard', { cardInstanceId: second.instanceId });
    assert.equal(whereIs(combat, second.instanceId), 'exhaust');
    act(combat, 'topOfDraw', { cardInstanceId: third.instanceId });
    assert.equal(whereIs(combat, third.instanceId), 'draw');
    assert.equal(combat.piles.draw[FIRST].instanceId, third.instanceId);
    const before = combat.piles.hand.length;
    const target = combat.piles.hand[FIRST];
    act(combat, 'duplicateCard', { cardInstanceId: target.instanceId });
    assert.equal(combat.piles.hand.length, before + 1);
    assert.ok(combat.piles.hand.some((card) =>
        card.cardId === target.cardId
        && card.instanceId !== target.instanceId
    ));
});

test('Force next card makes the named move the shown intent', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    const moves = Object.keys(combat.registries.enemies.get(enemy.enemyId).moves);
    const other = moves.find((id) => id !== enemy.intent?.moveId);
    act(combat, 'forceMove', {
        targetId: enemy.id,
        moveId: other,
    });
    assert.equal(enemy.intent.moveId, other);
});

test('Draw N and the refill and heal actions use the engine opcodes', () =>
{
    const combat = seededFight();
    act(combat, 'draw', { amount: 2 });
    assert.ok(combat.piles.hand.length >= 2);
    combat.player.hp = LOW_HP;
    act(combat, 'healPlayer');
    assert.equal(combat.player.hp, combat.player.maxHp);
});

test('the revert of an action is worked out from the fight before it runs', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    const before = enemy.hp;
    const back = RevertOf(combat, {
        type: TYPE,
        action: 'setHp',
        args: {
            targetId: enemy.id,
            value: LOW_HP,
        },
    });
    assert.deepEqual(back.args, {
        targetId: enemy.id,
        value: before,
    });
    assert.equal(
        RevertOf(combat, {
            type: TYPE,
            action: 'kill',
            args: { targetId: enemy.id },
        }),
        null,
    );
});

test('the same debug commands in a seeded fight give the same fight', () =>
{
    const run = () =>
    {
        const combat = seededFight();
        act(combat, 'setHp', {
            targetId: combat.enemies[FIRST].id,
            value: LOW_HP,
        });
        act(combat, 'discardCard', { cardInstanceId: combat.piles.hand[FIRST].instanceId });
        dispatch(combat, { type: 'endTurn' });
        return JSON.stringify({
            log: combat.eventLog,
            snapshot: serializeCombatSnapshot(combat),
        });
    };
    assert.equal(run(), run());
});

test(
    'upgrade marks the card upgraded and its revert undoes it; a card with no upgrade is '
        + 'refused',
    () =>
    {
        const combat = seededFight();
        const hasUpgrade = (card) => Boolean(combat.registries.cards.get(card.cardId).upgrade);
        const upgradable = combat.piles.hand.find(hasUpgrade);
        assert.ok(upgradable, 'the hand has a card with an upgrade authored');
        const back = RevertOf(combat, {
            type: TYPE,
            action: 'upgradeCard',
            args: { cardInstanceId: upgradable.instanceId },
        });
        act(combat, 'upgradeCard', { cardInstanceId: upgradable.instanceId });
        const now = () =>
            Object.values(combat.piles).flat()
                .find((card) => card.instanceId === upgradable.instanceId);
        assert.equal(now().upgraded, true);
        dispatch(combat, back);
        assert.equal(now().upgraded, false);
        const plain = combat.piles.hand.find((card) => !hasUpgrade(card));
        if (plain)
        {
            assert.throws(() => act(combat, 'upgradeCard', { cardInstanceId: plain.instanceId }));
        }
    },
);

test('reverting added stacks puts back the stacks held before, not zero', () =>
{
    const combat = seededFight();
    const enemy = () => combat.enemies[FIRST];
    const args = {
        targetId: enemy().id,
        status: 'frail',
        stacks: 3,
    };
    act(combat, 'addStatus', args);
    const held = enemy().statuses.frail.stacks;
    const more = {
        ...args,
        stacks: 2,
    };
    const back = RevertOf(combat, {
        type: TYPE,
        action: 'addStatus',
        args: more,
    });
    act(combat, 'addStatus', more);
    assert.ok(enemy().statuses.frail.stacks > held);
    dispatch(combat, back);
    assert.equal(enemy().statuses.frail.stacks, held);
});

test('reverting a removed status puts its stacks back, and one that was absent stays absent', () =>
{
    const combat = seededFight();
    const enemy = () => combat.enemies[FIRST];
    const args = {
        targetId: enemy().id,
        status: 'frail',
        stacks: 4,
    };
    act(combat, 'addStatus', args);
    const held = enemy().statuses.frail.stacks;
    const removal = {
        targetId: enemy().id,
        status: 'frail',
    };
    const back = RevertOf(combat, {
        type: TYPE,
        action: 'removeStatus',
        args: removal,
    });
    act(combat, 'removeStatus', removal);
    assert.ok(!enemy().statuses.frail);
    dispatch(combat, back);
    assert.equal(enemy().statuses.frail.stacks, held);
    const none = RevertOf(combat, {
        type: TYPE,
        action: 'addStatus',
        args: {
            ...args,
            status: 'vulnerable',
        },
    });
    act(combat, 'addStatus', {
        ...args,
        status: 'vulnerable',
    });
    dispatch(combat, none);
    assert.ok(!enemy().statuses.vulnerable);
});

test('every revert is a restore action built from what the fight held before', () =>
{
    Object.entries(registry.actions)
        .filter(([, spec]) => spec.revert)
        .forEach(([id, spec]) =>
        {
            assert.ok(spec.capture, `${id} declares what it captures`);
            assert.ok(registry.actions[spec.revert.action], `${id} reverts through an action`);
        });
});

test(
    'number arguments must be whole numbers inside their range, and a refusal changes '
        + 'nothing',
    () =>
    {
        const combat = seededFight();
        const enemy = combat.enemies[FIRST];
        const before = JSON.stringify(serializeCombatSnapshot(combat));
        const refused = [
            ['setHp', { targetId: enemy.id, value: 1.5 }, /whole number from 1 to 9999/],
            ['setHp', { targetId: enemy.id, value: -1 }, /Kill/],
            ['setHp', { targetId: enemy.id, value: '4' }, /whole number/],
            ['setHp', { targetId: enemy.id, value: Infinity }, /whole number/],
            ['setHp', { targetId: enemy.id, value: NaN }, /whole number/],
            ['addStatus', { targetId: enemy.id, status: 'frail', stacks: 0 }, /from 1 to 999/],
            ['addStatus', { targetId: enemy.id, status: 'frail', stacks: 1000 }, /from 1 to 999/],
            ['draw', { amount: 11 }, /from 1 to 10/],
            ['draw', {}, /whole number/],
        ];
        refused.forEach(([action, args, message]) =>
            assert.throws(() => act(combat, action, args), message)
        );
        assert.equal(JSON.stringify(serializeCombatSnapshot(combat)), before);
    },
);

test('names must be known: a fighter, a card in play and a status', () =>
{
    const combat = seededFight();
    assert.throws(() => act(combat, 'kill', { targetId: 'nobody' }), /known fighter/);
    assert.throws(
        () => act(combat, 'discardCard', { cardInstanceId: 'nothing' }),
        /known instance/,
    );
    assert.throws(() => act(combat, 'addStatus', {
        targetId: combat.enemies[FIRST].id,
        status: 'not-a-status',
        stacks: 1,
    }), /known status/);
    assert.throws(() => act(combat, 'addCard', {
        cardId: 'not-a-card',
        pile: 'hand',
    }), /known card/);
    assert.throws(() => act(combat, 'addCard', {
        cardId: combat.piles.hand[FIRST].cardId,
        pile: 'exhaust',
    }), /known pile/);
});

test('an inherited name is not an action or a move: constructor is refused', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    ['constructor', '__proto__', 'toString', 'hasOwnProperty'].forEach((name) =>
    {
        assert.throws(() => act(combat, name), /Unknown debug action/);
        assert.throws(() => act(combat, 'forceMove', {
            targetId: enemy.id,
            moveId: name,
        }), /Cannot force move/);
    });
});

const DRAW_ON_EXHAUST = {
    player: {
        fixture: {
            id: 'fixture',
            kind: 'property',
            rules: [
                {
                    triggers: [
                        {
                            on: 'cardExhausted',
                            do: [
                                {
                                    op: 'draw',
                                    amount: 1,
                                },
                            ],
                        },
                    ],
                },
            ],
        },
    },
};

function fightWithDrawOnExhaust()
{
    const combat = seededFight();
    combat.propertyMounts = structuredClone(DRAW_ON_EXHAUST);
    return combat;
}

test('a debug exhaust settles what the exhaust triggers inside the same command', () =>
{
    const combat = fightWithDrawOnExhaust();
    const handBefore = combat.piles.hand.length;
    const [first] = combat.piles.hand;
    act(combat, 'exhaustCard', { cardInstanceId: first.instanceId });
    assert.equal(whereIs(combat, first.instanceId), 'exhaust');
    assert.equal(combat.queue.length, 0, 'nothing is left waiting for a later command');
    assert.equal(combat.piles.hand.length, handBefore, 'the triggered draw replaced the card');
});

test('replaying the debug exhaust on the same seed gives the same fight', () =>
{
    const play = () =>
    {
        const combat = fightWithDrawOnExhaust();
        act(combat, 'exhaustCard', { cardInstanceId: combat.piles.hand[FIRST].instanceId });
        return combat;
    };
    const first = play();
    const second = play();
    const ids = (combat) =>
        ['hand', 'draw', 'discard', 'exhaust']
            .map((pile) => combat.piles[pile].map((card) => card.instanceId));
    assert.deepEqual(ids(second), ids(first));
    assert.equal(second.queue.length, 0);
});

const CHARGING_ENEMY_ID = 'fellWarden';
const CHARGING_MOVE = 'heldBlade';
const OTHER_MOVE = 'caneStrike';

function chargingFight()
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [CHARGING_ENEMY_ID],
    });
}

test('forcing a move while the enemy is charging one is refused and changes nothing', () =>
{
    const combat = chargingFight();
    const enemy = combat.enemies[FIRST];
    act(combat, 'forceMove', {
        targetId: enemy.id,
        moveId: CHARGING_MOVE,
    });
    dispatch(combat, { type: 'endTurn' });
    assert.equal(enemy.pendingMove?.moveId, CHARGING_MOVE, 'the move is charging');
    const intentBefore = JSON.stringify(enemy.intent);
    assert.throws(() => act(combat, 'forceMove', {
        targetId: enemy.id,
        moveId: OTHER_MOVE,
    }), /is charging/);
    assert.equal(enemy.pendingMove.moveId, CHARGING_MOVE);
    assert.equal(JSON.stringify(enemy.intent), intentBefore);
});

const EXTRA_FIELD = 'charges';
const EXTRA_VALUE = 2;

test('duplicating an upgraded card keeps its upgrade, steps and other fields under a new id', () =>
{
    const combat = seededFight();
    const chosen = combat.piles.hand.find((card) => (
        combat.registries.cards.get(card.cardId).upgrade
    ));
    const live = () =>
        Object.values(combat.piles).flat().find((card) => card.instanceId === chosen.instanceId);
    act(combat, 'upgradeCard', { cardInstanceId: chosen.instanceId });
    live()[EXTRA_FIELD] = EXTRA_VALUE;
    const before = new Set(Object.values(combat.piles).flat().map((card) => card.instanceId));
    act(combat, 'duplicateCard', { cardInstanceId: chosen.instanceId });
    const original = live();
    const copy = Object.values(combat.piles).flat().find((card) => !before.has(card.instanceId));
    assert.ok(copy, 'a copy is in play');
    assert.deepEqual(copy.upgradeSteps, original.upgradeSteps);
    assert.equal(copy[EXTRA_FIELD], EXTRA_VALUE);
    assert.notEqual(copy.instanceId, original.instanceId);
    assert.equal(copy.upgraded === true || copy.upgradeSteps?.length > 0, true, 'it is upgraded');
});

const COUNTER_ENEMY_ID = 'gildedKnight';
const COUNTER_MOVE = 'parry';
const NO_BLOCK = 0;

test('forcing a counter move settles what it queued: the queue is empty and Block is up', () =>
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [COUNTER_ENEMY_ID],
    });
    const enemy = combat.enemies[FIRST];
    assert.equal(enemy.block ?? NO_BLOCK, NO_BLOCK);
    act(combat, 'forceMove', {
        targetId: enemy.id,
        moveId: COUNTER_MOVE,
    });
    assert.equal(combat.queue.length, 0, 'nothing is left to resolve in a later command');
    assert.ok(enemy.block > NO_BLOCK, 'the counter gave its Block');
});

test('Set HP to 0 is refused with the Kill reason and changes nothing', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    const before = enemy.hp;
    assert.throws(() => act(combat, 'setHp', {
        targetId: enemy.id,
        value: 0,
    }), /Kill/);
    assert.equal(enemy.hp, before);
    assert.equal(enemy.alive, true);
});

test('Force next card drops the counter an earlier forced move armed', () =>
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: ['gildedKnight'],
    });
    const enemy = combat.enemies[FIRST];
    const force = (moveId) => act(combat, 'forceMove', {
        targetId: enemy.id,
        moveId,
    });
    force('parry');
    assert.ok(enemy.combatCounter, 'parry arms a counter');
    force('rally');
    assert.equal(enemy.intent.moveId, 'rally');
    assert.equal(enemy.combatCounter, undefined);
});

test('Set HP and its revert ignore the Survivor restoration bonus and its allowance', () =>
{
    const START_HP = 40;
    const SET_HP = 20;
    const ASHEN_BLIGHT_PAYMENT = 25;
    const combat = seededFight();
    const { player } = combat;
    payAshenBlight(combat, player, {
        amount: ASHEN_BLIGHT_PAYMENT,
        receiptId: 'debug-test',
        combatKey: 'debug-test',
    });
    chooseAshenBlightFeat(combat, player, {
        threshold: ASHEN_BLIGHT_PAYMENT,
        path: 'survivor',
    });
    assert.ok(ashenBlightBonuses(player).restorationBonusPct > 0, 'the feat is live');
    player.maxHp = Math.max(player.maxHp, START_HP);
    player.hp = START_HP;
    const allowanceBefore = JSON.stringify(player.ashenBlightCombat?.used);
    const back = RevertOf(combat, {
        type: TYPE,
        action: 'setHp',
        args: {
            targetId: player.id,
            value: SET_HP,
        },
    });
    act(combat, 'setHp', {
        targetId: player.id,
        value: SET_HP,
    });
    assert.equal(player.hp, SET_HP);
    act(combat, back.action, back.args);
    assert.equal(player.hp, START_HP);
    assert.equal(JSON.stringify(player.ashenBlightCombat?.used), allowanceBefore);
});
