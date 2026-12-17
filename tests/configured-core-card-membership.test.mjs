import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioFunction } from './helpers/score-studio-source.mjs';
import { buildTable, measureCards } from '../tools/combat-power-report.mjs';
import { configuredCustomCardIds, holdable, registries, shipped } from '../tools/lib/cardBudgetMeasure.mjs';
import coreConfig from '../tools/score-studio/studio/studioCore.json' with { type: 'json' };
import { filterMembership } from '../tools/score-studio/deckCatalog.js';

const smash = 'custom.copy_mwx6xoww';
const placeholder = 'custom.card_mwx49ejs';
const excludedLegacy = 'steelResolve';
// StudioFunction bodies keep their export keyword; new Function needs a plain declaration.
const EXPORT_PREFIX = /^\s*export /;

test('a configured nonstarter custom card is scored and belongs to its class survey without admitting authoring-only cards', () => {
  const starseer = holdable('starseer');
  assert.ok(configuredCustomCardIds.has(smash));
  assert.ok(starseer.ids.includes(smash));
  assert.equal(starseer.startingDeck.includes(smash), false, 'membership does not depend on the starter kit');
  assert.equal(starseer.kit.has(smash), false);
  assert.equal(holdable('reaver').ids.includes(smash), false);
  assert.equal(configuredCustomCardIds.has(placeholder), false);
  assert.equal(starseer.ids.includes(placeholder), false);
  assert.ok(shipped.content.cards.some(card => card.id === excludedLegacy), 'legacy exclusion applies even to a configured-profile row');
  assert.equal(holdable('reaver').ids.includes(excludedLegacy), false);
  const faces = measureCards();
  assert.ok(faces[smash]);
  assert.equal(Object.hasOwn(faces, placeholder), false);
  assert.equal(Object.hasOwn(faces, excludedLegacy), false);
  const table = buildTable().cardCombatPower;
  assert.ok(Number.isFinite(table[smash]?.raw));
  assert.ok(Number.isFinite(table[smash]?.cp));
  assert.equal(Object.hasOwn(table, placeholder), false);
  assert.equal(Object.hasOwn(table, excludedLegacy), false);
});

test('the fresh Studio list includes configured custom cards once and restores a draft by replacing their IDs', () => {
  const buildCardListSource = StudioFunction('BuildCardList').body.replace(EXPORT_PREFIX, '');
  const legacy = { id: 'legacy.unrelated', name: 'Unrelated legacy card', class: 'starseer' };
  const authoring = { id: placeholder, name: 'Authoring-only placeholder', class: 'starseer' };
  const studioRegistries = { cards: { all: () => [...registries.cards.all(), legacy, authoring] } };
  const scope = { registries: studioRegistries, configuredCustomCardIds, Clone: structuredClone, coreConfig };
  const cards = new Function(...Object.keys(scope), buildCardListSource + '\nreturn BuildCardList();')(...Object.values(scope));
  assert.equal(cards.filter(card => card.id === smash).length, 1);
  assert.equal(cards.some(card => card.id === placeholder || card.id === legacy.id || card.id === excludedLegacy), false);
  const state = { cards };
  const mergeBody = StudioFunction('mergeStudioCards').body;
  const mergeEnd = mergeBody.indexOf('\n}') + 2;
  assert.ok(mergeEnd > 2);
  const edited = { ...cards.find(card => card.id === smash), name: 'Edited Arcane Smash' };
  const mergeSource = mergeBody.slice(0, mergeEnd) + '\nmergeStudioCards(draftCards, []);';
  new Function('state', 'draftCards', mergeSource)(state, [edited]);
  assert.equal(state.cards.filter(card => card.id === smash).length, 1);
  assert.equal(state.cards.find(card => card.id === smash).name, edited.name);
  assert.ok(filterMembership(state, 'class:starseer').has(smash));
  assert.equal(filterMembership(state, 'class:reaver').has(smash), false);
  assert.equal(filterMembership(state, 'class:starseer').has(placeholder), false);
});
