import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deckCatalogOptions, resolveStudioDeck, filterMembership } from '../tools/score-studio/deckCatalog.js';
import { copyDeckList, groupedDeckCards, groupedDeckItems, initDeckListPanel } from '../tools/score-studio/deckListPanel.js';
import { GetLoadout, ReplaceLoadouts, RemoveItemsFromLoadout } from '../tools/score-studio/loadoutStore.js';
import { withKitDom } from './helpers/dom.mjs';
import { FillDeckFilter } from '../tools/score-studio/studioToolsModal.js';
import { removeSelectedCardsFromDeck } from '../tools/score-studio/cardSelection.js';
import { StudioText } from '../tools/score-studio/studioText.js';
import { GenerateSubclassCatalog } from '../src/model/subclassCardGenerator.js';
import { ReadResolvedContent } from '../tools/lib/content-templates.mjs';

function generatedState() {
  const catalog = GenerateSubclassCatalog({ seed: 'deck-catalog' });
  const base = ReadResolvedContent('games/ashenspire/packs/core/cards.json');
  return { cards: [...base, ...catalog.cards], items: [],
    customClasses: [], customDecks: catalog.lists.map(list => ({ id: `subclass-list.${list.id}`, name: list.name, assignedClassId: list.classId, cardIds: list.cardIds, itemKeys: [] })) };
}

test('class views include the actual generated and original class cards without persisting virtual decks', () => {
  const state = generatedState(), snapshot = structuredClone(state);
  const reaver = resolveStudioDeck(state, 'class:reaver');
  const expected = state.cards.filter(card => card.class === 'reaver').map(card => card.id);
  assert.deepEqual(reaver.cardIds, expected);
  assert.equal(new Set(reaver.cardIds).size, expected.length);
  assert.ok(reaver.cardIds.every(id => state.cards.find(card => card.id === id).class === 'reaver'));
  assert.deepEqual(resolveStudioDeck(state, 'class:colorless').cardIds, state.cards.filter(card => !card.class || card.class === 'colorless').map(card => card.id));
  assert.deepEqual(resolveStudioDeck(state, 'all').cardIds, state.cards.map(card => card.id));
  assert.equal(reaver.readOnly, true); assert.equal(reaver.virtual, true);
  assert.equal(groupedDeckCards(state, 'class:reaver').shown, expected.length);
  assert.deepEqual(state, snapshot);
});

test('user decks remain Custom even when assigned a class; only subclass templates are class lists', () => {
  const state = { cards: [], items: [], customClasses: [{ id: 'custom_scholar', name: 'Scholar' }], customDecks: [
    { id: 'deck_martial', name: 'My Reaver', assignedClassId: 'reaver', cardIds: [], itemKeys: [], isActiveDeckList: true },
    { id: 'subclass-list.bloodletter', name: 'Bloodletter', assignedClassId: 'reaver', cardIds: [], itemKeys: [] },
  ] };
  const options = deckCatalogOptions(state);
  assert.deepEqual(options[0], { id: 'all', value: 'all', name: 'All', label: 'All', group: null, kind: 'all', readOnly: true, cardCount: 0, itemCount: 0 });
  const custom = options.find(row => row.value === 'deck_martial');
  assert.equal(custom.kind, 'custom'); assert.equal(custom.group, 'Custom decks'); assert.match(custom.label, /My Reaver · Custom.*Active/);
  assert.equal(options.find(row => row.id === 'subclass-list.bloodletter').group, 'Class decks');
  assert.equal(options.find(row => row.id === 'class:custom_scholar').label, 'Scholar · Class');
  assert.equal(options.find(row => row.id === 'class:colorless').label, 'Shared · Class');
});

test('item class views obey authored class fields, default only neutral items to Shared, and filter custom item membership', () => {
  const state = { cards: [{ id: 'classless', name: 'Imported neutral' }], items: [
    { key: 'a', name: 'A', kind: 'weapon', class: 'reaver', classId: 'rogue' },
    { key: 'b', name: 'B', kind: 'armour', classId: 'rogue' },
    { key: 'c', name: 'C', kind: 'relic', assignedClassId: 'herald' },
    { key: 'neutral', name: 'Neutral', kind: 'relic' },
  ], customDecks: [] };
  ReplaceLoadouts([{ id: 'my_items', name: 'Equipment', itemKeys: ['b', 'neutral'] }]);
  assert.deepEqual([...filterMembership(state, 'class:reaver', 'items')], ['a']);
  assert.deepEqual([...filterMembership(state, 'class:rogue', 'items')], ['b']);
  assert.deepEqual([...filterMembership(state, 'class:herald', 'items')], ['c']);
  assert.deepEqual([...filterMembership(state, 'class:colorless', 'items')], ['neutral']);
  assert.deepEqual([...filterMembership(state, 'class:colorless', 'cards')], ['classless']);
  assert.deepEqual([...filterMembership(state, 'my_items', 'items')], ['b', 'neutral']);
  assert.equal(groupedDeckItems(state, 'class:rogue').groups[0].items[0].key, 'b');
  assert.equal(filterMembership(state, 'all', 'items'), null);
});

test('copying a virtual class deck makes an editable Custom deck while the class aggregate stays unchanged', () => {
  const state = generatedState();
  state.items = [{ key: 'weapon.reaver', name: 'Sword', kind: 'weapon', class: 'reaver' }];
  const original = resolveStudioDeck(state, 'class:reaver');
  const created = copyDeckList(state, 'class:reaver', 'My build');
  const next = { ...state, customDecks: created.customDecks };
  assert.deepEqual(created.deck.cardIds, original.cardIds); assert.equal('itemKeys' in created.deck, false);
  assert.equal(created.deck.assignedClassId, 'reaver'); assert.equal(resolveStudioDeck(next, created.deck.id).readOnly, false);
  const oneCard = created.deck.cardIds[0];
  next.customDecks = removeSelectedCardsFromDeck(next.customDecks, created.deck.id, [oneCard]);
  assert.equal(resolveStudioDeck(next, created.deck.id).cardIds.length, original.cardIds.length - 1); assert.equal(resolveStudioDeck(next, created.deck.id).itemKeys.length, 0); assert.equal(typeof RemoveItemsFromLoadout, 'function');
  assert.deepEqual(resolveStudioDeck(next, 'class:reaver'), original);
  assert.equal(deckCatalogOptions(next).find(row => row.id === created.deck.id).group, 'Custom decks');
  assert.throws(() => removeSelectedCardsFromDeck(state.customDecks, 'class:reaver', [oneCard]), { message: StudioText('gallery.decks.chooseFirst') });
});

test('missing IDs are reported without losing references; invalid/deleted filters match nothing', () => {
  const state = { cards: [{ id: 'known', class: 'reaver' }], items: [], customDecks: [{ id: 'partial', name: 'Partial', cardIds: ['known', 'missing', 'known'] }] };
  ReplaceLoadouts([{ id: 'gear', name: 'Gear', itemKeys: ['missing.item'] }]);
  const view = resolveStudioDeck(state, 'partial');
  assert.deepEqual(view.cardIds, ['known', 'missing']); assert.deepEqual(view.missingCardIds, ['missing']); assert.deepEqual(resolveStudioDeck(state, 'gear').missingItemKeys, ['missing.item']);
  assert.equal(resolveStudioDeck(state, 'class:invented'), null);
  assert.equal(resolveStudioDeck(state, 'deleted'), null); assert.deepEqual([...filterMembership(state, 'deleted')], []);
  assert.deepEqual([...filterMembership(state, 'class:invented', 'items')], []);
});

test('a deck row selects its card and expands in place', () => withKitDom(dom => {
  const state = { cards: [{ id: 'a', name: 'Alpha', class: 'colorless', type: 'skill' }, { id: 'b', name: 'Beta', class: 'colorless', type: 'skill' }], items: [],
    customDecks: [{ id: 'mine', name: 'Mine', cardIds: ['a', 'b'], itemKeys: [] }], selectedCardId: 'a' };
  const calls = [];
  const panel = initDeckListPanel({ document: dom.document, state, pushHistory() {},
    selectCard: id => { state.selectedCardId = id; calls.push(['select', id]); } });
  assert.equal(panel.element.querySelector('[data-deck-note]').textContent, StudioText('gallery.deckList.rowsNote', { noun: StudioText('gallery.nouns.card') }));
  const head = panel.element.querySelector('[data-deck-card-id="b"] .deck-member-head');
  head.click();
  assert.deepEqual(calls, [['select', 'b']]);
  const row = panel.element.querySelector('[data-deck-card-id="b"]');
  assert.ok(row.classList.contains('is-expanded'));
  assert.ok(row.querySelector('.deck-member-body'));
  row.querySelector('.deck-member-head').click();
  assert.ok(!panel.element.querySelector('[data-deck-card-id="b"]').classList.contains('is-expanded'));
}));

test('the Items filter lists loadouts so migrated equipment lists stay selectable', () => {
  ReplaceLoadouts([{ id: 'kit', name: 'Kit', itemKeys: ['a'] }]);
  const state = { cards: [], items: [{ key: 'a' }], customClasses: [], customDecks: [] };
  assert.equal(deckCatalogOptions(state).some(row => row.id === 'kit'), false);
  const loadout = deckCatalogOptions(state, { withLoadouts: true }).find(row => row.id === 'kit');
  assert.equal(loadout.kind, 'loadout');
  assert.equal(loadout.itemCount, 1);
  assert.equal(loadout.label, StudioText('toolsDialogs.deckCatalog.option', { name: 'Kit', kind: StudioText('toolsDialogs.deckCatalog.loadoutKind'), active: '' }));
  ReplaceLoadouts([]);
});

// A select with just what FillDeckFilter uses: options in groups, a value, change events.
function fakeSelectPage()
{
  const node = () => ({ children: [], append(...more) { this.children.push(...more); } });
  const select = {
    ...node(),
    value: '',
    listeners: [],
    get options() { return this.children.flatMap(child => child.children.length ? child.children : [child]); },
    replaceChildren() { this.children = []; },
    addEventListener(type, listener) { this.listeners.push(listener); },
    dispatchEvent() { this.listeners.forEach(listener => listener()); },
    dataset: {},
  };
  Object.defineProperty(select, 'value', {
    get() { return this.current ?? ''; },
    set(next) { this.current = this.options.some(option => option.value === next) ? next : ''; },
  });
  return {
    select,
    globals: {
      Option: function Option(label, value) { return { ...node(), textContent: label, value }; },
      document: { getElementById: () => select, createElement: () => node() },
    },
  };
}

test('a deck filter whose loadout was deleted falls back to All and tells the gallery', () => {
  const { select, globals } = fakeSelectPage();
  const saved = { Option: globalThis.Option, document: globalThis.document };
  Object.assign(globalThis, globals);
  try {
    ReplaceLoadouts([{ id: 'kit', name: 'Kit', itemKeys: [] }]);
    const state = { cards: [], items: [], customClasses: [], customDecks: [] };
    FillDeckFilter('filter-item-deck', state);
    select.value = 'kit';
    let changes = 0;
    select.addEventListener('change', () => { changes += 1; });
    FillDeckFilter('filter-item-deck', state);
    assert.equal(changes, 0);
    ReplaceLoadouts([]);
    FillDeckFilter('filter-item-deck', state);
    assert.equal(select.value, 'all');
    assert.equal(changes, 1);
  } finally {
    Object.assign(globalThis, saved);
    ReplaceLoadouts([]);
  }
});
