// Flowing Transition (base.immediate-stance-transition): "Immediately choose a
// maneuver stance." Playing it with a pick must leave the player in that stance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } from '../src/model/gameProfile.js';
import { createCombat, dispatch, cardChoicePlan } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { CORE_MANEUVERS_ON_AUTHOR } from './helpers/maneuvers-on.mjs';

const CARD = 'base.immediate-stance-transition';
// The worked picks name the old six maneuvers, so Core plays them (not the stance triangle).
const CORE_PROFILE_ID = 'core';
function fight(profileId) {
  const author = profileId === CORE_PROFILE_ID
    ? CORE_MANEUVERS_ON_AUTHOR
    : profileId;
  const gameProfile = resolveGameProfile(author);
  const registries = bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle, gameProfile)), gameProfile);
  return createCombat({ registries, rng: createRng(311), gameProfile,
    ...(profileId === 'current' ? { combatExpansionVersion: 2, reactionRulesVersion: 1 } : {}),
    enemyIds: ['wanderingSoldier'], player: { classId: 'reaver', hp: 80, maxHp: 80, mana: 5, maxMana: 5,
      stamina: 5, maxStamina: 5, energyMax: 5, drawPerTurn: 5, attributes: {}, relicIds: [],
      deck: [{ instanceId: 'ft', cardId: CARD }] } });
}
const current = c => c.player.combatStance && c.player.combatStance.maneuver;

for (const profile of ['core']) {
  for (const maneuver of ['attack', 'smash', 'defend', 'sweep', 'counter', 'casting']) {
    test(`Flowing Transition (${profile}) choosing ${maneuver} enters ${maneuver}`, () => {
      const c = fight(profile);
      assert.ok(c.piles.hand.some(x => x.instanceId === 'ft'), 'card in opening hand');
      assert.equal(cardChoicePlan(c, 'ft').kind, 'stance');
      dispatch(c, { type: 'playCard', cardInstanceId: 'ft', choice: maneuver });
      // Core names the casting stance 'prepared' (configuredStance); the other six keep their id.
      assert.equal(current(c), profile === 'core' && maneuver === 'casting' ? 'prepared' : maneuver);
    });
  }
}

// Owner 2026-11-01: Evade is a tag, never a stance, so it is not an offered pick and a forged choice is refused.
test('Flowing Transition offers no Evade stance', () => {
  const c = fight('core');
  assert.ok(!cardChoicePlan(c, 'ft').options.some(o => o.id === 'evade'));
  assert.throws(() => dispatch(c, { type: 'playCard', cardInstanceId: 'ft', choice: 'evade' }), /Choose a stance/);
});

// Label: the Casting pick shows "Prepared" in Core (owner 2026-11-01); other profiles keep "Casting".
const label = (c, id) => cardChoicePlan(c, 'ft').options.find(o => o.id === id).name;
test('Flowing Transition shows "Prepared" for the casting pick in Core', () => {
  assert.equal(label(fight('core'), 'casting'), 'Prepared');
});
