import test from 'node:test';
import assert from 'node:assert/strict';
import { persistedEventLog } from '../src/model/runStorage.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { combatSnapshotProblems } from '../src/model/combatSnapshot.js';
import { createRng } from '../src/engine/rng.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { getStacks } from '../src/engine/statuses.js';

// The fixture's own Parry Guard; the primed Counter adds its Ward on top.
const PARRY_GUARD = 9;
const PRIMED_WARD = 2;
const SUPPORT_BLOCK = 3;

function registry(effects = [])
{
    return createRegistries({
        ...contentBundle,
        enemies: contentBundle.enemies.map(enemy =>
            enemy.id === 'gildedKnight' ? { ...enemy, firstMove: 'parry' } : enemy
        ),
        enemyMoves: contentBundle.enemyMoves.map(move =>
            move.enemyId !== 'gildedKnight'
                ? move
                : {
                    ...move,
                    weight: move.id === 'thrust' ? 1 : 0,
                    ...(move.id === 'parry' ? { effects, block: PARRY_GUARD } : {}),
                }
        ),
    });
}
function player()
{
    return {
        classId: 'reaver',
        hp: 500,
        maxHp: 500,
        mana: 10,
        maxMana: 10,
        energyMax: 3,
        drawPerTurn: 1,
        deck: [{ instanceId: 'guard', cardId: 'defend' }],
        relicIds: [],
    };
}
function fight(registries)
{
    const options = { registries, rng: createRng(340), enemyIds: ['gildedKnight'] };
    return createCombat({ ...options, player: player() });
}
function finishTurn(combat)
{
    dispatch(combat, { type: 'endTurn' });
}
const blockEvents = combat =>
    combat.eventLog.filter(event =>
        event.type === 'blockGained' && event.targetId === combat.enemies[0].id
    );

const mode = 'solo';
test(`${mode} Counter defense prepares once and leaves no phantom Block on fresh Attack`, () =>
{
    const combat = fight(registry()), enemy = combat.enemies[0];
    assert.equal(enemy.intent.moveId, 'parry');
    assert.equal(enemy.intent.counterDefensePrimed, true);
    assert.equal(enemy.block, PARRY_GUARD + PRIMED_WARD, 'printed Guard plus Ward');
    assert.deepEqual(blockEvents(combat).map(event => event.amount), [PARRY_GUARD, PRIMED_WARD]);
    finishTurn(combat);
    assert.equal(enemy.intent.moveId, 'thrust');
    assert.equal(enemy.combatCounter, undefined);
    assert.equal(enemy.intent.counterDefensePrimed, undefined);
    assert.equal(enemy.block, 0, 'expired Counter defense is not replayed');
    assert.equal(enemy.wardBlock, 0);
    assert.deepEqual(blockEvents(combat).map(event => event.amount), [PARRY_GUARD, PRIMED_WARD]);
});
test(`${mode} Counter keeps support effects that were not primed`, () =>
{
    const combat = fight(registry([
            { op: 'block', target: 'self', amount: SUPPORT_BLOCK },
            { op: 'applyStatus', target: 'self', status: 'strength', stacks: 2 },
        ])),
        enemy = combat.enemies[0];
    finishTurn(combat);
    assert.equal(
        enemy.block,
        SUPPORT_BLOCK,
        'only support recipe Block resolves after the primed defense expires',
    );
    assert.equal(getStacks(enemy, 'strength'), 2);
    const supportEvents = [PARRY_GUARD, PRIMED_WARD, SUPPORT_BLOCK];
    assert.deepEqual(blockEvents(combat).map(event => event.amount), supportEvents);
});

test('saved committed Counter remembers primed defense without replaying it after reload', () =>
{
    const registries = registry();
    const combat = fight(registries);
    const snapshot = serializeCombatSnapshot(combat);
    assert.equal(snapshot.enemies[0].intent.counterDefensePrimed, true);
    const loaded = restoreCombatSnapshot({
        registries,
        rng: createRng(340, combat.rng.getCounters()),
        snapshot,
    });
    assert.equal(loaded.enemies[0].intent.counterDefensePrimed, true);
    finishTurn(loaded);
    finishTurn(combat);
    assert.equal(loaded.enemies[0].block, 0);
    assert.deepEqual(persistedEventLog(loaded.eventLog), persistedEventLog(combat.eventLog));
    for (const value of ['true', 1, null])
    {
        const malformed = structuredClone(snapshot);
        malformed.enemies[0].intent.counterDefensePrimed = value;
        assert.ok(
            combatSnapshotProblems(malformed).some(problem =>
                problem.includes('counterDefensePrimed must be boolean')
            ),
        );
    }
    const malformed = structuredClone(snapshot);
    malformed.enemies[0].intent.combatProfile.maneuver = 'attack';
    assert.ok(
        combatSnapshotProblems(malformed).some(problem =>
            problem.includes('counterDefensePrimed requires the committed Counter move')
        ),
    );
});

test('older unprimed Counter intent still resolves its ordinary Block payload', () =>
{
    const combat = fight(registry());
    delete combat.enemies[0].intent.counterDefensePrimed;
    finishTurn(combat);
    assert.equal(combat.enemies[0].block, PARRY_GUARD);
    const replayEvents = [PARRY_GUARD, PRIMED_WARD, PARRY_GUARD];
    assert.deepEqual(blockEvents(combat).map(event => event.amount), replayEvents);
});
