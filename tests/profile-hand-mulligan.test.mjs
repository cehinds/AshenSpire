import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/profile-hand-rules/mulligan.json' with { type: 'json' };
import { ProfileFight, DeckOf, FIGHT } from './helpers/profile-hand-combat.mjs';
import { dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';

const idsOf = cards => cards.map(card => card.instanceId);

function mulliganFight()
{
    return ProfileFight({
        rows: fixture.rows,
        deck: DeckOf(fixture.deckSize),
    });
}

function mulligan(combat, cardInstanceIds)
{
    return dispatch(combat, {
        type: FIGHT.intents.mulligan,
        cardInstanceIds,
    });
}

test(fixture.names.drawsAsMany, () =>
{
    const combat = mulliganFight();
    const handBefore = idsOf(combat.piles.hand);
    mulligan(combat, handBefore.slice(0, fixture.returnCount));
    assert.equal(combat.piles.hand.length, handBefore.length);
    assert.equal(combat.piles.draw.length + combat.piles.hand.length, fixture.deckSize);
    assert.ok(combat.mulliganUsed);
});

test(fixture.names.once, () =>
{
    const combat = mulliganFight();
    const [first] = idsOf(combat.piles.hand);
    mulligan(combat, [first]);
    assert.throws(() => mulligan(combat, [first]));
});

test(fixture.names.pastCount, () =>
{
    const combat = mulliganFight();
    const tooMany = idsOf(combat.piles.hand).slice(0, fixture.tooManyCount);
    assert.throws(() => mulligan(combat, tooMany));
});

test(fixture.names.rowOff, () =>
{
    const combat = ProfileFight({ rows: [] });
    assert.throws(() => mulligan(combat, []));
});

test(fixture.names.saved, () =>
{
    const combat = mulliganFight();
    mulligan(combat, []);
    const snapshot = serializeCombatSnapshot(combat);
    assert.equal(snapshot.mulliganUsed, true);
    const restored = restoreCombatSnapshot({
        registries: combat.registries,
        rng: createRng(fixture.snapshotSeed),
        snapshot: structuredClone(snapshot),
    });
    assert.equal(restored.mulliganUsed, true);
});
