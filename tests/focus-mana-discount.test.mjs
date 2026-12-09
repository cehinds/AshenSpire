// Owner 2026-11-01: an equipped armament carrying the Focus item type takes 1 Mana off every magic card, floored at 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createCombat, dispatch, previewCard, cardPlayCosts } from '../src/engine/combat.js';
import { playingCardModel } from '../src/model/playingCard.js';
import { focusManaDiscount } from '../src/model/focusMana.js';
import { firstAffordableCard } from '../tools/simbot.mjs';
import { RealBlockSkillCard } from './helpers/real-cards.mjs';

const { focusManaCards } = JSON.parse(
  readFileSync(new URL('./fixtures/studio-test-cases.json', import.meta.url), 'utf8'),
);
const baseSkill = RealBlockSkillCard();
const cards = focusManaCards.matrix.map(spec => ({
  ...structuredClone(baseSkill),
  id: spec.id,
  name: spec.id,
  costRule: 'fixed',
  cost: spec.cost,
  staminaCost: spec.cost,
  manaCost: spec.manaCost,
  tags: spec.spell ? [...focusManaCards.spellTags] : [...focusManaCards.physicalTags],
}));
// Card tags are read from the tagging table, so each fixture's tags are registered there.
const tagging = cards.flatMap(c => c.tags.map(tagId => ({ family: 'card', scope: '', objectId: c.id, tagId })));
const registries = createRegistries({ ...contentBundle, cards: [...contentBundle.cards, ...cards], tagging: [...contentBundle.tagging, ...tagging] });

const PREPARED = { maneuver: 'casting', camp: 'spell' };
function fight(rightHand, { mana = 10, stance = PREPARED } = {}) {
  const run = createRunState({ registries, classId: 'starseer', seed: 7 });
  run.loadout.sets.rightHand[0] = rightHand;
  run.loadout.sets.leftHand[0] = null;
  run.loadout.active.rightHand = 0;
  run.loadout.active.leftHand = 0;
  const player = { id: 'player', classId: 'starseer', loadout: run.loadout, hp: 80, maxHp: 80, mana, maxMana: 10, stamina: 10, maxStamina: 10,
    energyMax: 10, drawPerTurn: 5, orderedDraw: true, relicIds: [],
    deck: cards.map(c => ({ cardId: c.id, instanceId: c.id })) };
  const combat = createCombat({ registries, rng: createRng(11), player, enemyIds: ['wanderingSoldier'] });
  if (stance) combat.player.combatStance = { ...stance };
  return combat;
}

test('a Focus sceptre takes 1 Mana off each card, floored at 0, and leaves Stamina alone', () => {
  const plain = fight('greatsword'), focus = fight('boneSceptre');
  for (const spec of focusManaCards.matrix.filter(entry => entry.spell)) {
    assert.equal(cardPlayCosts(plain, spec.id).mana, spec.expectedBase, `${spec.id} without Focus`);
    assert.equal(cardPlayCosts(focus, spec.id).mana, spec.expectedReduced, `${spec.id} with Focus`);
    assert.equal(cardPlayCosts(focus, spec.id).stamina, cardPlayCosts(plain, spec.id).stamina, `${spec.id}: Stamina unchanged`);
    assert.equal(previewCard(focus, spec.id).manaCost, spec.expectedReduced, `${spec.id}: preview agrees`);
  }
});

test('a non-magic card that costs Mana gets no Focus discount; face, preview and paid cost agree', () => {
  const plain = fight('greatsword'), focus = fight('boneSceptre');
  assert.equal(focusManaDiscount(registries, focus.loadout, 'starseer', registries.cards.get('wp2'), focus.player), 0);
  assert.equal(focusManaDiscount(registries, focus.loadout, 'starseer', registries.cards.get('mp2'), focus.player), 1);
  assert.equal(focusManaDiscount(registries, focus.loadout, 'starseer', undefined, focus.player), 0, 'no card given: no discount');
  assert.equal(cardPlayCosts(focus, 'wp2').mana, 2);
  assert.equal(cardPlayCosts(plain, 'wp2').mana, 2);
  assert.equal(previewCard(focus, 'wp2').manaCost, 2);
  const badge = playingCardModel(registries, { cardId: 'wp2', instanceId: 'wp2' }, { preview: previewCard(focus, 'wp2') }).costs.mana;
  assert.equal(badge, 2, 'card face shows the full cost');
  const before = focus.player.mana;
  dispatch(focus, { type: 'playCard', cardInstanceId: 'wp2' });
  assert.equal(before - focus.player.mana, 2, 'paid Mana equals the face');
});

test('the card face badge and the Mana actually spent show the reduced cost', () => {
  const combat = fight('boneSceptre');
  const badge = id => playingCardModel(registries, { cardId: id, instanceId: id }, { preview: previewCard(combat, id) }).costs.mana;
  assert.equal(badge('mp2'), 1);
  assert.equal(badge('mp1'), 0);
  const before = combat.player.mana;
  dispatch(combat, { type: 'playCard', cardInstanceId: 'mp2' });
  assert.equal(before - combat.player.mana, 1, 'MP spent is the reduced cost');
});

test('a card payable only after the discount is not blocked as unaffordable', () => {
  const focus = fight('boneSceptre', { mana: 1 });
  // The bot's affordability check (tools/simbot.mjs) prices through the same resolver.
  focus.piles.hand = focus.piles.hand.filter(c => c.instanceId === 'mp2');
  assert.equal(firstAffordableCard(registries, focus)?.instanceId, 'mp2');
  dispatch(focus, { type: 'playCard', cardInstanceId: 'mp2' });
  assert.equal(focus.player.mana, 0);
  const plain = fight('greatsword', { mana: 1 });
  plain.piles.hand = plain.piles.hand.filter(c => c.instanceId === 'mp2');
  assert.equal(firstAffordableCard(registries, plain), undefined);
  assert.throws(() => dispatch(plain, { type: 'playCard', cardInstanceId: 'mp2' }), /mana/i);
});

test('the discount does not stack and every shipped Focus armament and sceptre is known', () => {
  assert.equal(focusManaDiscount(registries, fight('boneSceptre').loadout, 'starseer', registries.cards.get('mp2'), { combatStance: PREPARED }), 1);
  assert.equal(focusManaDiscount(registries, fight('greatsword').loadout, 'starseer', registries.cards.get('mp2'), { combatStance: PREPARED }), 0);
  const focusTag = registries.balance.mana.focusItemType;
  const focusIds = [...registries.equipment.armaments?.values?.() ?? []].filter(p => (p.itemTypeTags || []).includes(focusTag)).map(p => p.id).sort();
  assert.ok(focusIds.length > 0, 'shipped equipment JSON defines at least one Focus armament');
  for (const id of focusIds) {
    assert.equal(focusManaDiscount(registries, fight(id).loadout, 'starseer', registries.cards.get('mp2'), { combatStance: PREPARED }), 1, `${id} grants Focus discount`);
  }
});

test('two equipped Focus armaments still give a single -1 (owner, 2026-11-01: Focus does not stack)', () => {
  const run = createRunState({ registries, classId: 'starseer', seed: 7 });
  run.loadout.sets.rightHand[0] = 'boneSceptre';
  run.loadout.sets.leftHand[0] = 'emberlightSceptre';
  run.loadout.active.rightHand = 0; run.loadout.active.leftHand = 0;
  const pieces = ['rightHand', 'leftHand'].map(slot => run.loadout.sets[slot][0]);
  assert.deepEqual(pieces, ['boneSceptre', 'emberlightSceptre']);
  assert.equal(focusManaDiscount(registries, run.loadout, 'starseer', registries.cards.get('mp2'), { combatStance: PREPARED }), 1);
  const player = { id: 'player', classId: 'starseer', loadout: run.loadout, hp: 80, maxHp: 80, mana: 10, maxMana: 10, stamina: 10, maxStamina: 10,
    energyMax: 10, drawPerTurn: 5, orderedDraw: true, relicIds: [], deck: cards.map(c => ({ cardId: c.id, instanceId: c.id })) };
  const combat = createCombat({ registries, rng: createRng(11), player, enemyIds: ['wanderingSoldier'] });
  combat.player.combatStance = { ...PREPARED };
  for (const [id, reduced] of [['mp2', 1], ['mp1', 0], ['mp0', 0], ['mp5', 4]]) assert.equal(cardPlayCosts(combat, id).mana, reduced, id);
});

test('Focus discounts only in the Prepared stance (owner, 2026-11-01)', () => {
  const mp2 = registries.cards.get('mp2'), wp2 = registries.cards.get('wp2');
  const sceptre = fight('boneSceptre'), plain = fight('greatsword');
  // Prepared + Focus + magic card: discounted.
  assert.equal(cardPlayCosts(sceptre, 'mp2').mana, 1);
  assert.equal(focusManaDiscount(registries, sceptre.loadout, 'starseer', mp2, sceptre.player), 1);
  // The Core "prepared" id reads the same as the stored "casting" maneuver.
  assert.equal(focusManaDiscount(registries, sceptre.loadout, 'starseer', mp2, { combatStance: { maneuver: 'prepared' } }), 1);
  // Any other stance, or no stance, with Focus: no discount.
  for (const stance of [{ maneuver: 'defend' }, { maneuver: 'attack' }, { maneuver: 'neutral' }, null]) {
    const other = fight('boneSceptre', { stance });
    assert.equal(cardPlayCosts(other, 'mp2').mana, 2, `stance ${stance?.maneuver ?? 'none'}: full price`);
    assert.equal(previewCard(other, 'mp2').manaCost, 2);
  }
  // Prepared without Focus: none.
  assert.equal(cardPlayCosts(plain, 'mp2').mana, 2);
  // Prepared + Focus + non-magic card: none.
  assert.equal(cardPlayCosts(sceptre, 'wp2').mana, 2);
  assert.equal(focusManaDiscount(registries, sceptre.loadout, 'starseer', wp2, sceptre.player), 0);
});

test('Focus follows a mid-turn stance change; face, preview and paid cost agree', () => {
  const combat = fight('boneSceptre', { stance: { maneuver: 'defend' } });
  const face = () => playingCardModel(registries, { cardId: 'mp2', instanceId: 'mp2' }, { preview: previewCard(combat, 'mp2') }).costs.mana;
  assert.equal(face(), 2);
  combat.player.combatStance = { ...PREPARED };
  assert.equal(face(), 1, 'entering Prepared lowers the face');
  assert.equal(cardPlayCosts(combat, 'mp2').mana, 1);
  combat.player.combatStance = { maneuver: 'attack' };
  assert.equal(face(), 2, 'leaving Prepared restores the price');
  combat.player.combatStance = { ...PREPARED };
  const before = combat.player.mana, shown = face();
  dispatch(combat, { type: 'playCard', cardInstanceId: 'mp2' });
  assert.equal(before - combat.player.mana, shown, 'paid Mana equals the face');
});
