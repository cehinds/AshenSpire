// Cantrips and basics cost no Mana: a rank-down upgrade zeroes it, and the generator never offers a Mana cut on one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyUpgradeSteps, RANK_DOWN_TAG } from '../src/model/cardUpgrade.js';
import { rollUpgradeStep, upgradeStepRng } from '../src/model/cardUpgradeSteps.js';
import { upgradeBasic } from '../src/model/cardUpgradeLimits.js';
import { ReadResolvedContent } from '../tools/lib/content-templates.mjs';

const spell = (extra = {}) => ({ id: 't.bolt', name: 'Bolt', type: 'attack', rarity: 'uncommon', cost: 1, staminaCost: 1, manaCost: 2, keywords: [],
  tags: ['source:spell', 'camp:spell', 'school:fire'], effects: [{ op: 'damage', target: 'enemy', amount: 8 }], ...extra });
const tagStep = { k: 'tag', tag: RANK_DOWN_TAG };

test('a rank-down step takes the Mana cost from 2 to 0 and keeps Stamina', () => {
  const out = applyUpgradeSteps(spell(), [tagStep]);
  assert.equal(out.manaCost, 0);
  assert.equal(out.staminaCost, 1);
  assert.ok(out.tags.includes(RANK_DOWN_TAG));
});

test('a saved instance with the step resolves to 0 Mana whatever the step order', () => {
  const saved = [{ k: 'cost', pool: 'mp' }, tagStep, { k: 'dmg', n: 2 }];
  const out = applyUpgradeSteps(spell(), saved);
  assert.equal(out.manaCost, 0);
  assert.equal(upgradeBasic(spell(), { upgradeSteps: saved }), true);
  assert.equal(applyUpgradeSteps(spell(), [{ k: 'cost', pool: 'mp' }]).manaCost, 1);
});

test('the generator offers a Mana cut on a cantrip while it has Mana, and none once rank down made it 0 (owner 2026-11-22, no card has a minimum)', () => {
  const pools = (card, applied = []) => {
    const seen = new Set();
    for (let i = 0; i < 300; i += 1) { const s = rollUpgradeStep(card, applied, applied.length, upgradeStepRng(i, 'x', i)); if (s?.k === 'cost') seen.add(s.pool); }
    return seen;
  };
  assert.ok(pools(spell()).has('mp'), 'a plain spell still gets the Mana cut');
  assert.ok(pools(spell({ tags: ['source:spell', 'camp:spell', RANK_DOWN_TAG] })).has('mp'), 'a cantrip with Mana can lose it');
  assert.ok(pools(spell({ rarity: 'common', tags: ['camp:physical'] })).has('mp'), 'a Basic with Mana can lose it');
  assert.ok(!pools(spell({ manaCost: 0 })).has('mp'), 'a card at 0 Mana has nothing to cut');
  const becameOne = applyUpgradeSteps(spell(), [tagStep]);
  assert.ok(!pools(becameOne, [tagStep]).has('mp'));
});

test('rank down is not offered where zeroing Mana would raise the multi-hit Stamina floor, and a saved copy prints the floor', async () => {
  const { multiHitSpFloor } = await import('../src/model/actionCosts.js');
  const edge = () => ({ id: 't.edge', name: 'Edge', type: 'attack', rarity: 'uncommon', cost: 1, staminaCost: 1, manaCost: 1, keywords: [],
    tags: ['source:spell', 'camp:spell'], effects: [{ op: 'damage', target: 'enemy', amount: 4, hits: 2 }] });
  assert.equal(multiHitSpFloor(edge()), 1);
  assert.equal(multiHitSpFloor(edge(), { mana: 0 }), 2);
  for (let i = 0; i < 300; i += 1) {
    const s = rollUpgradeStep(edge(), [], 0, upgradeStepRng(i, 'x', i));
    assert.ok(!(s?.k === 'tag' && s.tag === RANK_DOWN_TAG), 'no rank down on a 2-hit Mana card at 1 SP');
  }
  const saved = applyUpgradeSteps(edge(), [tagStep]);
  assert.equal(saved.manaCost, 0);
  assert.equal(saved.staminaCost, multiHitSpFloor(saved, { mana: saved.manaCost }));
  assert.equal(saved.cost, saved.staminaCost);
});

test('a zero-cost card (core.flick) is never offered rank down', async () => {
  const { readFileSync } = await import('node:fs');
  const cards = ReadResolvedContent('games/ashenspire/packs/core/cards.json');
  const flick = cards.find((c) => c.id === 'core.flick');
  assert.ok(flick && flick.staminaCost === 0, 'core.flick is a 0 SP card');
  for (let i = 0; i < 2000; i += 1) {
    const s = rollUpgradeStep(flick, [], 0, upgradeStepRng(i, 'flick', i));
    assert.ok(!(s?.k === 'tag' && s.tag === RANK_DOWN_TAG), `seed ${i}`);
  }
});
