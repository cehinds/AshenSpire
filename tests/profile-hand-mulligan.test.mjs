import test from 'node:test';
import assert from 'node:assert/strict';
import { ProfileFight, DeckOf } from './helpers/profile-hand-combat.mjs';
import { dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';

const MULLIGAN_ROWS = Object.freeze([
    {
        id: 'mulligan',
        active: true,
        count: 2,
    },
]);
const TOO_MANY = 3;
const SNAPSHOT_SEED = 7;

const idsOf = cards => cards.map(card => card.instanceId);

function mulliganFight(rows = MULLIGAN_ROWS)
{
    return ProfileFight({
        rows,
        deck: DeckOf(20),
    });
}

test('a mulligan puts the chosen cards back and draws as many', () =>
{
    const combat = mulliganFight();
    const handBefore = idsOf(combat.piles.hand);
    const returned = handBefore.slice(0, 2);
    dispatch(combat, {
        type: 'mulligan',
        cardInstanceIds: returned,
    });
    assert.equal(combat.piles.hand.length, handBefore.length);
    assert.equal(combat.piles.draw.length + combat.piles.hand.length, 20);
    assert.ok(combat.mulliganUsed);
});

test('a mulligan can be used once', () =>
{
    const combat = mulliganFight();
    const [first] = idsOf(combat.piles.hand);
    dispatch(combat, {
        type: 'mulligan',
        cardInstanceIds: [first],
    });
    assert.throws(() => dispatch(combat, {
        type: 'mulligan',
        cardInstanceIds: [first],
    }));
});

test('a mulligan is refused past its count', () =>
{
    const combat = mulliganFight();
    const tooMany = idsOf(combat.piles.hand).slice(0, TOO_MANY);
    assert.throws(() => dispatch(combat, {
        type: 'mulligan',
        cardInstanceIds: tooMany,
    }));
});

test('a mulligan is refused while the row is off', () =>
{
    const combat = ProfileFight({ rows: [] });
    assert.throws(() => dispatch(combat, {
        type: 'mulligan',
        cardInstanceIds: [],
    }));
});

test('a used mulligan survives a saved fight', () =>
{
    const combat = mulliganFight();
    dispatch(combat, {
        type: 'mulligan',
        cardInstanceIds: [],
    });
    const snapshot = serializeCombatSnapshot(combat);
    assert.equal(snapshot.mulliganUsed, true);
    const restored = restoreCombatSnapshot({
        registries: combat.registries,
        rng: createRng(SNAPSHOT_SEED),
        snapshot: JSON.parse(JSON.stringify(snapshot)),
    });
    assert.equal(restored.mulliganUsed, true);
});
