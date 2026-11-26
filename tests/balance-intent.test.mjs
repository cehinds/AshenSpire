// tools/balance-intent.mjs: intent DPS must stay finite when an enemy carries an
// enemy reaction move (a move with `reaction` and no `weight`). Such a move is
// never rolled as an intent (src/engine/combat.js weightedMovePick), so it must
// not enter the weighting; before the fix it made every enemy with one print NaN.

import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { intentStats } from '../tools/balance-intent.mjs';

test('a reaction move with no weight does not change intent DPS', () => {
  const base = {
    hp: [10, 10],
    moves: {
      thrust: { intent: 'attack', damage: 10, weight: 50 },
      rally: { intent: 'buff', weight: 50 },
    },
  };
  const withReaction = {
    ...base,
    moves: { ...base.moves, counter: { intent: 'attack', damage: 3, reaction: { on: ['playerAction'], minIncoming: 0 } } },
  };
  const a = intentStats(base);
  const b = intentStats(withReaction);
  assert.ok(Number.isFinite(b.dps), `dps is ${b.dps}`);
  assert.ok(Number.isFinite(b.heal), `heal is ${b.heal}`);
  assert.equal(a.dps, 5);
  assert.equal(b.dps, a.dps);
});

test('locked moves are still excluded from intent DPS', () => {
  const def = {
    hp: [10, 10],
    moves: {
      thrust: { intent: 'attack', damage: 10, weight: 100 },
      phase2: { intent: 'attack', damage: 99, weight: 100, locked: true },
    },
  };
  assert.equal(intentStats(def).dps, 10);
});

test('every shipped enemy has a finite intent DPS and self-heal', () => {
  for (const def of contentBundle.enemies) {
    const { dps, heal } = intentStats(def);
    assert.ok(Number.isFinite(dps), `${def.id} intent dps is ${dps}`);
    assert.ok(Number.isFinite(heal), `${def.id} heal is ${heal}`);
  }
});

test('JSON tuning of damage, hits, healing and weights changes the weighted report', () => {
  // These numbers belong to this fixture, not to a shipped enemy's balance.
  // A valid content-only retune must not require updating a golden DPS value.
  const fixture = ({ damage, hits, attackWeight, healWeight, heal }) => ({
    hp: [10, 10],
    moves: {
      attack: { intent: 'attack', damage, hits, weight: attackWeight },
      recover: { intent: 'buff', weight: healWeight, effects: [{ op: 'heal', amount: heal }] },
      counter: { intent: 'attack', damage: 1000000, weight: 1000000, reaction: { on: ['playerAction'] } },
      phase2: { intent: 'attack', damage: 1000000, weight: 1000000, locked: true },
    },
  });
  const cases = [
    [{ damage: 11, hits: 2, attackWeight: 3, healWeight: 1, heal: 6 }, { dps: 16.5, heal: 1.5 }],
    [{ damage: 17, hits: 3, attackWeight: 1, healWeight: 3, heal: 6 }, { dps: 12.75, heal: 4.5 }],
    [{ damage: 0, hits: 2, attackWeight: 1, healWeight: 1, heal: 10 }, { dps: 0, heal: 5 }],
  ];
  for (const [parameters, expected] of cases) {
    // Round-trip the authored shape so this covers ordinary JSON data inputs.
    const def = JSON.parse(JSON.stringify(fixture(parameters)));
    assert.deepEqual(intentStats(def), expected);
    const scaledWeights = structuredClone(def);
    for (const move of Object.values(scaledWeights.moves)) move.weight *= 7;
    assert.deepEqual(intentStats(scaledWeights), expected, 'uniform weight scaling preserves probabilities');
  }
  const base = fixture({ damage: 11, hits: 2, attackWeight: 3, healWeight: 1, heal: 6 });
  const tuned = structuredClone(base);
  tuned.moves.attack.damage = 15;
  assert.deepEqual(intentStats(tuned), { dps: 22.5, heal: 1.5 });
  assert.equal(intentStats(tuned).dps - intentStats(base).dps, 6, 'four damage across two hits at 75% adds six DPS');
});
