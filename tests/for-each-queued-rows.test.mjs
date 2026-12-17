// A for-each over enemies queues one child per enemy in expanded combat; each child names its
// enemy by id, so a snapshot between rows resumes the same, and a row whose enemy is gone does nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { createRng } from '../src/engine/rng.js';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import {
    FIRST,
    StartFight,
    PlayFirstCard,
    AnswerChoice,
} from './helpers/codex-fixture-fight.mjs';

function startRows()
{
    const combat = StartFight(
        {
            triggers: [],
            effects: structuredClone(fixture.effects.eachEnemyChoiceThenDamage),
        },
        {
            ...fixture.expandedOptions,
            enemyIds: fixture.twoEnemyIds,
        },
    );
    PlayFirstCard(combat);
    return combat;
}

function hpsOf(combat)
{
    return combat.enemies.map(enemy => enemy.hp);
}

function finish(combat)
{
    while (combat.pendingCardChoice)
    {
        AnswerChoice(combat);
    }
    return hpsOf(combat);
}

test('a snapshot taken between the rows of a for-each resumes to the same result', () =>
{
    const start = startRows();
    const before = hpsOf(start);
    const control = finish(start);
    const combat = startRows();
    AnswerChoice(combat);
    const restored = restoreCombatSnapshot({
        registries: combat.registries,
        rng: createRng(fixture.seed, combat.rng.getCounters()),
        snapshot: JSON.parse(JSON.stringify(serializeCombatSnapshot(combat))),
    });
    assert.deepEqual(finish(restored), control);
    assert.ok(control.every((hp, index) => hp < before[index]));
});

test('a row whose enemy is gone before it runs does nothing', () =>
{
    const combat = startRows();
    const initial = hpsOf(combat);
    AnswerChoice(combat);
    const gone = combat.enemies[fixture.deadRowIndex];
    const hpBefore = gone.hp;
    gone.alive = false;
    const hps = finish(combat);
    assert.equal(hps[fixture.deadRowIndex], hpBefore);
    assert.ok(hps[FIRST] < initial[FIRST]);
});

test('queued rows name their enemy by id, never by a live entity', () =>
{
    const combat = startRows();
    const saved = JSON.parse(JSON.stringify(serializeCombatSnapshot(combat)));
    const rows = saved.abilityQueue.map(action => action.meta?.each).filter(Boolean);
    assert.ok(rows.length > FIRST);
    for (const row of rows)
    {
        assert.equal(typeof row.entityId, 'string');
        assert.equal(row.entity, undefined);
    }
});
