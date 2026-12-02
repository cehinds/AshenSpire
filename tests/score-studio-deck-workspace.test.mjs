// The Decks view helpers: a new deck's unique name, the one-card toggle and the rename.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import {
  AddCardsToDeck,
  CreateEmptyDeck,
  EnsureEditableDeck,
  initDeckWorkspace,
  RenameDeck,
  ToggleCardInDeck,
  UniqueDeckName,
} from '../tools/score-studio/deckWorkspace.js';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/score-studio-deck-workspace.json', import.meta.url), 'utf8'),
);
const baseName = 'New deck';

function freshState()
{
  return structuredClone(fixture.state);
}

test('a new deck name takes the lowest free number', () =>
{
  for (const row of fixture.uniqueNames)
  {
    const decks = row.taken.map(name => ({ name }));
    assert.equal(UniqueDeckName(decks, baseName), row.expected);
  }
});

test('creating an empty deck adds it with a name no deck has', () =>
{
  const state = freshState();
  const created = CreateEmptyDeck(state);
  assert.equal(created.deck.name, 'New deck 2');
  assert.deepEqual(created.deck.cardIds, []);
  assert.equal(created.customDecks.length, state.customDecks.length + 1);
  assert.equal(created.customDecks.at(-1), created.deck);
  assert.equal(state.customDecks.length, 2, 'the state is not changed');
});

test('the toggle adds or removes only the one card', () =>
{
  for (const row of fixture.toggles)
  {
    const state = freshState();
    const result = ToggleCardInDeck(state, row.deckId, row.cardId);
    const deck = result.customDecks.find(entry => entry.id === row.deckId);
    assert.equal(result.added, row.added, row.label);
    assert.deepEqual(deck.cardIds, row.cardIds, row.label);
    const other = result.customDecks.find(entry => entry.id === fixture.readOnlyDeckId);
    assert.deepEqual(other.cardIds, ['core.a'], 'other decks keep their cards');
  }
});


test('a rename trims the name and a blank name changes nothing', () =>
{
  for (const row of fixture.renames)
  {
    const state = freshState();
    const decks = RenameDeck(state.customDecks, 'custom.deck', row.name);
    assert.equal(decks.find(deck => deck.id === 'custom.deck').name, row.expected);
  }
});

test('dropping cards adds only the ones the deck lacks', () =>
{
  for (const row of fixture.drops)
  {
    const state = freshState();
    const result = AddCardsToDeck(state.customDecks, row.deckId, row.cardIds);
    const deck = result.customDecks.find(entry => entry.id === row.deckId);
    assert.equal(result.added, row.added, row.label);
    assert.deepEqual(deck.cardIds, row.cardIds.length ? row.cardsAfter : deck.cardIds, row.label);
  }
});

test('a custom deck is edited in place', () =>
{
  const state = freshState();
  const target = EnsureEditableDeck(state, fixture.editable.customDeckId);
  assert.equal(target.copied, false);
  assert.equal(target.deckId, fixture.editable.customDeckId);
});

test('a built-in list is edited through a new editable copy', () =>
{
  const state = freshState();
  const target = EnsureEditableDeck(state, fixture.editable.builtInDeckId);
  assert.equal(target.copied, true);
  assert.notEqual(target.deckId, fixture.editable.builtInDeckId);
  const copy = target.customDecks.find(deck => deck.id === target.deckId);
  assert.equal(copy.name, fixture.editable.copyName);
  assert.deepEqual(copy.cardIds, ['core.a']);
  assert.equal(state.customDecks.length, 2, 'the state is not changed');
});

test('the All list cannot be edited', () =>
{
  assert.equal(EnsureEditableDeck(freshState(), fixture.editable.allDeckId), null);
});

function workspaceFixture(dom, extra = {})
{
  const { document: doc } = dom;
  doc.body.innerHTML = '<div id="tab-cards"><div class="cards-gallery-pane"></div></div>'
    + '<section id="panel"><div class="deck-list-heading"></div></section>';
  const state = freshState();
  const toasts = [];
  const opened = [];
  const history = [];
  const workspace = initDeckWorkspace({
    document: doc,
    state,
    pushHistory: () => history.push(true),
    saveDraft() {},
    syncAllViews() {},
    toast: text => toasts.push(text),
    getView: () => 'decks',
    getGallery: () => 'cards',
    getPanelElement: () => doc.getElementById('panel'),
    selectedCardIds: () => extra.selectedCardIds || [],
    isDecksUnsaved: () => false,
    save() {},
    testDeck() {},
    activeDeckId: () => opened.at(-1) ?? 'custom.deck',
    openDeck: id => opened.push(id),
  });
  return { state, workspace, toasts, opened, history };
}

test('a second edit of a built-in list lands in the copy already made', () => withKitDom(dom =>
{
  const { state, workspace } = workspaceFixture(dom);
  const addCard = cardId => (decks, id) => AddCardsToDeck(decks, id, [cardId]).customDecks;
  const first = workspace.mutateDeck(fixture.editable.builtInDeckId, addCard('core.b'));
  const second = workspace.mutateDeck(fixture.editable.builtInDeckId, addCard('core.a'));
  assert.equal(second, first, 'the same copy takes both edits');
  assert.equal(state.customDecks.filter(deck => deck.name.includes('(copy)')).length, 1);
  assert.deepEqual(
    state.customDecks.find(deck => deck.id === first).cardIds,
    ['core.a', 'core.b'],
  );
}));

function createMockDataTransfer()
{
  const values = new Map();
  return {
    values,
    transfer: {
      effectAllowed: '',
      dropEffect: '',
      setData: (type, value) => values.set(type, value),
      getData: type => values.get(type) || '',
    },
  };
}

test('dragging one of three selected cards adds all three in one history step', () =>
  withKitDom(dom =>
  {
    const spec = fixture.multiDrag;
    const {
      state,
      workspace,
      toasts,
      history,
    } = workspaceFixture(dom, {
      selectedCardIds: spec.selectedIds,
    });
    state.cards.push(...structuredClone(spec.extraCards));

    const tile = dom.document.createElement('div');
    workspace.decorateTile(tile, spec.draggedCard);

    const { values, transfer } = createMockDataTransfer();
    const dragStart = new dom.Event('dragstart', { cancelable: true });
    dragStart.dataTransfer = transfer;
    tile.dispatchEvent(dragStart);
    assert.deepEqual(JSON.parse(values.get(spec.mimeType)), spec.selectedIds);

    const deckRow = dom.document.querySelector(spec.targetDeckSelector);
    const drop = new dom.Event('drop', {
      cancelable: true,
      bubbles: true,
    });
    drop.dataTransfer = transfer;
    deckRow.dispatchEvent(drop);

    const deck = state.customDecks.find(entry => entry.id === spec.targetDeckId);
    assert.deepEqual(deck.cardIds, spec.expectedCardIds);
    assert.equal(history.length, spec.expectedHistoryCount);
    assert.ok(toasts.at(-1).includes(spec.expectedToastSubstring));
  }));
