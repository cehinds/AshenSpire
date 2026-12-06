import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import storageConfig from '../tools/score-studio/studio/config/storage.json' with { type: 'json' };
import {
  initCardEditorDock,
  CARD_EDITOR_DOCK_KEY,
  FilterNoteId,
} from '../tools/score-studio/cardEditorDock.js';
import { GalleryKind } from '../tools/score-studio/workingContext.js';
import { createAddCardTile, CaptureCardTilePositions, animateCardInsertion } from '../tools/score-studio/addCardTile.js';
import { StudioText } from '../tools/score-studio/studioText.js';

const storageKeys = storageConfig.keys;

// The fixture's cards and the filter notice's parts, for the filter notice test.
const FilterNoteFixture = Object.freeze({
  ActiveCardId: 'a',
  ActiveCardName: 'Alpha',
  OtherCardId: 'b',
  ClearCall: 'clear',
  TextSelector: 'span',
  ButtonSelector: 'button',
  EntityNameId: 'customization-entity-name',
  EntityNameTextSelector: '.customization-entity-name-text',
  AriaLabelAttribute: 'aria-label',
  ClearAriaLabel: StudioText('editorDock.filterNote.clearLabel'),
});

function fixture(dom, stored = new Map(), extra = {}, { scoreSummary = false } = {}) {
  const { document: doc } = dom;
  const create = doc.createElement;
  doc.createElement = tag => {
    const node = create(tag);
    if (tag === 'dialog') {
      node.showModal = () => { node.open = true; };
      node.close = () => { node.open = false; node.dispatchEvent(new dom.Event('close')); };
    }
    return node;
  };
  doc.body.innerHTML = `<main class="studio-main">
    <section id="tab-cards"><div class="cards-layout"><div class="cards-gallery-pane"><div class="names-row"></div><div id="cards-grid"><div class="studio-card-tile" data-card-id="a"><div class="studio-card-stage"></div></div><div class="studio-card-tile" data-card-id="b"><div class="studio-card-stage"></div></div></div></div><div id="inspector-resizer" class="inspector-resizer"></div><aside id="card-inspector" class="card-inspector"><div class="inspector-preview-wrap"><div id="inspector-card-preview"></div>${scoreSummary ? '<div id="inspector-score-summary"></div>' : ''}</div><input id="edit-name"></aside></div></section>
    <section id="tab-items"><div class="cards-layout"><div class="cards-gallery-pane"><div class="names-row"></div><div id="items-grid"><div class="item-grid-tile" data-item-key="weapon:one"><div></div></div><div class="item-grid-tile" data-item-key="weapon:two"><div></div></div></div></div><div id="item-inspector-resizer" class="inspector-resizer"></div><aside id="item-inspector-pane" class="card-inspector"><div id="item-preview-host" class="item-preview-host"></div><input id="item-edit-name"></aside></div></section>
    <section id="tab-weights" class="studio-panel"><input id="weight-value"></section>
    <section id="tab-art" class="studio-panel"><input id="art-value"></section>
    <div id="deck-panel"><input id="deck-name"></div>
  </main>`;
  const state = { selectedCardId: 'a', selectedItemKey: 'weapon:one', cards: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }] };
  const calls = [];
  const ctx = { document: doc, state, viewFactories: { deckList: () => doc.getElementById('deck-panel') },
    storage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
    selectCard: id => { state.selectedCardId = id; calls.push(['selectCard', id]); },
    selectItem: id => { state.selectedItemKey = id; calls.push(['selectItem', id]); },
    getSelectedItemId: () => state.selectedItemKey,
    getSelectedItemName: id => id === 'weapon:one' ? 'First weapon' : 'Second weapon',
    renameCard: id => calls.push(['renameCard', id]), balanceCard: id => calls.push(['balanceCard', id]),
    renameItem: id => calls.push(['renameItem', id]), balanceItem: id => calls.push(['balanceItem', id]),
    onViewChange: view => calls.push(['view', view]),
    ...extra,
  };
  const cardInput = doc.getElementById('edit-name'), itemInput = doc.getElementById('item-edit-name');
  const api = initCardEditorDock(ctx);
  return { api, state, calls, stored, cardInput, itemInput, doc };
}

test('customization views reuse live inputs and preserve the gallery and selection across context changes', () => withKitDom(dom => {
  const { api, doc, state, cardInput, itemInput } = fixture(dom);
  const gallery = doc.getElementById('cards-grid'), weights = doc.getElementById('weight-value');
  cardInput.value = 'Unsaved card'; itemInput.value = 'Unsaved item'; weights.value = '17';
  api.setView('weights');
  assert.equal(api.getView(), 'weights');
  assert.equal(doc.getElementById('cards-grid'), gallery);
  assert.equal(state.selectedCardId, 'a');
  assert.ok(doc.getElementById('studio-customization-pane').querySelector('#weight-value'));
  api.setContext('items');
  assert.equal(api.getView(), 'weights');
  assert.ok(doc.getElementById('tab-items').querySelector('#studio-customization-pane'));
  assert.equal(weights.value, '17');
  api.setView('properties');
  assert.equal(doc.getElementById('card-inspector').hidden, true);
  assert.equal(doc.getElementById('item-inspector-pane').hidden, false);
  api.setContext('cards');
  assert.equal(doc.getElementById('edit-name'), cardInput);
  assert.equal(cardInput.value, 'Unsaved card'); assert.equal(itemInput.value, 'Unsaved item');
  for (const id of ['edit-name', 'item-edit-name', 'weight-value', 'art-value', 'deck-name', 'studio-customization-pane']) assert.equal(doc.querySelectorAll(`#${id}`).length, 1, id);
}));

test('ordinary selection leaves the editor closed and only the selected tile exposes Edit', () => withKitDom(dom => {
  const { api, state, doc } = fixture(dom);
  api.setDocked(false);
  assert.equal(doc.getElementById('card-editor-modal').open, undefined);
  const [a, b] = doc.querySelectorAll('#cards-grid .studio-card-tile');
  assert.ok(a.querySelector('.card-editor-edit-button'));
  assert.ok(a.querySelector('.studio-card-stage .card-editor-edit-button'), 'Edit is owned by the art stage');
  assert.equal(b.querySelector('.card-editor-edit-button'), null);
  state.selectedCardId = 'b'; api.refresh(); api.refresh();
  assert.equal(a.querySelector('.card-editor-edit-button'), null);
  assert.equal(b.querySelectorAll('.card-editor-edit-button').length, 1);
  b.click(); assert.ok(!doc.getElementById('card-editor-modal').open);
  b.querySelector('.card-editor-edit-button').click();
  assert.equal(doc.getElementById('card-editor-modal').open, true);
  assert.ok(doc.getElementById('card-editor-modal').querySelector('#edit-name'));
}));

test('floating card and item Edit actions do not trigger their gallery selection handlers', () => withKitDom(dom => {
  const { api, doc } = fixture(dom);
  let selected = 0;
  const card = doc.querySelector('#cards-grid .studio-card-tile');
  card.addEventListener('click', () => selected++);
  card.querySelector('.card-editor-edit-button').click();
  assert.equal(selected, 0);
  api.editItem('weapon:one');
  const item = doc.querySelector('#items-grid .item-grid-tile');
  item.addEventListener('click', () => selected++);
  assert.ok(item.querySelector('.studio-item-card-stage .card-editor-edit-button'));
  item.querySelector('.card-editor-edit-button').click();
  assert.equal(selected, 0);
}));

test('undocked Edit opens the one pane in a modal, native cancel returns focus, docking restores its current home', () => withKitDom(dom => {
  const { api, doc, cardInput, stored } = fixture(dom);
  api.setDocked(false); // Docked Edit stays in place (see the docked Edit test below).
  let edits = 0; cardInput.addEventListener('input', () => edits++);
  api.edit('b');
  const modal = doc.getElementById('card-editor-modal');
  assert.equal(modal.open, true); assert.equal(api.isDocked(), false);
  assert.equal(stored.get(CARD_EDITOR_DOCK_KEY), 'false');
  assert.equal(modal.querySelector('#edit-name'), cardInput);
  cardInput.dispatchEvent(new dom.Event('input'));
  const cancel = new dom.Event('cancel', { cancelable: true }); modal.dispatchEvent(cancel);
  assert.equal(cancel.defaultPrevented, true); assert.equal(modal.open, false);
  assert.equal(doc.activeElement.dataset.cardId, 'b');
  api.edit('b'); doc.getElementById('card-editor-modal-dock').click();
  assert.equal(api.isDocked(), true); assert.equal(modal.open, false);
  assert.ok(doc.getElementById('tab-cards').querySelector('#edit-name'));
  cardInput.dispatchEvent(new dom.Event('input'));
  assert.equal(edits, 2, 'the original input and its sole listener survived both moves');
}));

test('card and item modal actions address only the selected object, including item focus return', () => withKitDom(dom => {
  const { api, doc, calls, state } = fixture(dom);
  api.setDocked(false);
  api.edit('b'); doc.getElementById('card-editor-rename').click();
  assert.ok(calls.some(row => row[0] === 'renameCard' && row[1] === 'b'));
  assert.equal(doc.getElementById('card-editor-balance').hidden, true, 'a card rebalances from the strip menu');
  api.editItem('weapon:two');
  assert.equal(state.selectedItemKey, 'weapon:two');
  assert.ok(doc.getElementById('card-editor-modal').querySelector('#item-edit-name'));
  doc.getElementById('card-editor-rename').click(); doc.getElementById('card-editor-balance').click();
  assert.ok(calls.some(row => row[0] === 'renameItem' && row[1] === 'weapon:two'));
  assert.ok(calls.some(row => row[0] === 'balanceItem' && row[1] === 'weapon:two'));
  doc.getElementById('card-editor-modal-close').click();
  assert.equal(doc.activeElement.closest('.item-grid-tile').dataset.itemKey, 'weapon:two');
  assert.equal(doc.activeElement.classList.contains('card-editor-edit-button'), true);
  assert.equal(doc.querySelectorAll('#items-grid .card-editor-edit-button').length, 1);
}));

test('canceling a globally undocked item editor returns to its focusable Edit action', () => withKitDom(dom => {
  const { api, doc } = fixture(dom);
  api.setContext('items');
  doc.getElementById('item-editor-gallery-toggle').click();
  const modal = doc.getElementById('card-editor-modal');
  assert.equal(modal.open, true);
  modal.dispatchEvent(new dom.Event('cancel', { cancelable: true }));
  assert.equal(modal.open, false);
  assert.equal(doc.activeElement.tagName, 'BUTTON');
  assert.equal(doc.activeElement.classList.contains('card-editor-edit-button'), true);
  assert.equal(doc.activeElement.closest('.item-grid-tile').dataset.itemKey, 'weapon:one');
}));

test('saved undocking and views restore without opening a dialog; keyboard resizing works on both galleries', () => withKitDom(dom => {
  const stored = new Map([[CARD_EDITOR_DOCK_KEY, 'false'], [storageKeys.customizationView, 'design']]);
  const { api, doc } = fixture(dom, stored);
  assert.equal(api.isDocked(), false); assert.equal(api.getView(), 'design');
  assert.ok(!doc.getElementById('card-editor-modal').open);
  api.setDocked(true);
  const resize = doc.getElementById('item-inspector-resizer');
  resize.dispatchEvent(new dom.Event('keydown', { key: 'ArrowLeft', cancelable: true }));
  assert.equal(stored.get(storageKeys.inspectorWidth), '440');
  assert.ok(doc.getElementById('tab-items').querySelector('#studio-customization-pane'));
  assert.equal(api.getView(), 'design');
  assert.doesNotThrow(() => api.setView('invented'));
  assert.equal(api.getView(), 'design', 'an unknown view changes nothing');
  api.setView('weights'); api.open();
  assert.equal(api.getView(), 'weights', 'opening an undocked view keeps its active content');
  assert.equal(doc.getElementById('card-editor-modal').open, true);
}));

test('the Add card cell is one accessible action and never participates in card selection or position capture', () => withKitDom(dom => {
  const { doc } = fixture(dom);
  const grid = doc.getElementById('cards-grid');
  let additions = 0;
  const tile = createAddCardTile({ document: doc, onAdd: () => additions++ });
  grid.prepend(tile);
  assert.equal(tile.classList.contains('studio-card-tile'), false);
  assert.equal(tile.hasAttribute('data-card-id'), false);
  assert.equal(tile.querySelector('[data-card-selection]'), null);
  const buttons = tile.querySelectorAll('button');
  assert.equal(buttons.length, 1); assert.equal(buttons[0].getAttribute('aria-label'), StudioText('editorDock.addCard.label'));
  buttons[0].click(); assert.equal(additions, 1);
  assert.deepEqual([...CaptureCardTilePositions(grid).keys()], ['a', 'b']);
}));

test('insertion animation moves existing cards from their prior positions and respects reduced motion', () => withKitDom(dom => {
  const { doc } = fixture(dom), grid = doc.getElementById('cards-grid');
  const [a, b] = grid.querySelectorAll('.studio-card-tile');
  a.box = { left: 10, top: 20 }; b.box = { left: 210, top: 20 };
  const before = CaptureCardTilePositions(grid);
  a.box = { left: 210, top: 20 }; b.box = { left: 10, top: 320 };
  const added = doc.createElement('div'); added.className = 'studio-card-tile'; added.dataset.cardId = 'new'; added.box = { left: 10, top: 20 }; grid.append(added);
  const calls = [];
  for (const tile of [a, b, added]) tile.animate = (frames, options) => { calls.push({ id: tile.dataset.cardId, frames, options }); return { cancel() {} }; };
  assert.equal(animateCardInsertion(grid, 'new', { before, reducedMotion: true }).length, 0);
  assert.equal(calls.length, 0);
  assert.equal(animateCardInsertion(grid, 'new', { before, reducedMotion: false }).length, 3);
  assert.match(calls.find(call => call.id === 'a').frames[0].transform, /-200px/);
  assert.equal(calls.find(call => call.id === 'new').frames[0].opacity, 0);
  assert.ok(calls.every(call => call.options.duration === 180));
}));

test('one native preview moves into the active entity header and stays there in every view', () => withKitDom(dom => {
  const { api, doc } = fixture(dom);
  const entity = doc.getElementById('customization-entity');
  const wrap = doc.querySelector('.inspector-preview-wrap'), itemHost = doc.getElementById('item-preview-host');
  assert.equal(entity.getAttribute('role'), 'region');
  assert.equal(wrap.closest('#customization-entity'), entity);
  assert.equal(doc.getElementById('card-inspector').querySelector('.inspector-preview-wrap'), null, 'moved, not cloned');
  for (const view of ['design', 'weights', 'decks', 'properties']) {
    api.setView(view);
    assert.equal(doc.querySelectorAll('.inspector-preview-wrap').length, 1, view);
    assert.equal(doc.querySelector('.inspector-preview-wrap'), wrap, view);
    assert.equal(doc.querySelectorAll('#inspector-card-preview').length, 1, view);
    assert.equal(wrap.hidden, false, view);
  }
  api.setContext('items');
  assert.equal(itemHost.closest('#customization-entity'), entity);
  assert.equal(itemHost.hidden, false); assert.equal(wrap.hidden, true);
  assert.equal(entity.getAttribute('aria-label'), StudioText('editorDock.entity.activeItem'));
  assert.equal(doc.querySelector('.customization-entity-name-text').textContent, 'First weapon');
}));

test('the scope line names what each view changes and labels the pane scope', () => withKitDom(dom => {
  const { api, doc } = fixture(dom);
  const pane = doc.getElementById('studio-customization-pane'), scope = doc.getElementById('customization-scope');
  const expected = {
    properties: ['card', StudioText('editorDock.scope.properties', { noun: StudioText('editorDock.nouns.card'), name: 'Alpha' })],
    design: ['shared', StudioText('editorDock.scope.design')],
    weights: ['global', StudioText('editorDock.scope.weights')],
    decks: ['deck', StudioText('editorDock.scope.decks')],
  };
  for (const [view, [kind, text]] of Object.entries(expected)) {
    api.setView(view);
    assert.equal(pane.getAttribute('data-scope'), kind, view);
    assert.equal(scope.textContent, text, view);
    assert.equal(doc.querySelector('.customization-entity-name-text').textContent, 'Alpha', view);
  }
  api.setView('properties'); api.setContext('items');
  assert.equal(scope.textContent, StudioText('editorDock.scope.properties', { noun: StudioText('editorDock.nouns.item'), name: 'First weapon' }));
}));

test('docked Edit selects and shows Properties in place without opening the dialog', () => withKitDom(dom => {
  const { api, doc, state, calls } = fixture(dom);
  api.setView('weights');
  api.edit('b');
  const modal = doc.getElementById('card-editor-modal');
  assert.ok(!modal.open, 'no dialog while docked');
  assert.equal(api.isDocked(), true);
  assert.equal(api.getView(), 'properties');
  assert.equal(state.selectedCardId, 'b');
  assert.ok(calls.some(row => row[0] === 'selectCard' && row[1] === 'b'));
  assert.ok(doc.getElementById('tab-cards').querySelector('#studio-customization-pane'));
  assert.equal(doc.activeElement, doc.getElementById('customization-entity-name'), 'focus goes to the heading, not a field');
  assert.equal(doc.querySelector('.customization-entity-name-text').textContent, 'Beta');
  doc.querySelector('#cards-grid [data-card-id="b"] .card-editor-edit-button').click();
  assert.ok(!modal.open);
}));

test('an invalid or missing selection shows the empty state and disables card actions', () => withKitDom(dom => {
  const { api, doc, state, calls } = fixture(dom);
  const pane = doc.getElementById('studio-customization-pane'), empty = doc.getElementById('customization-empty');
  assert.equal(pane.getAttribute('data-empty'), 'false'); assert.equal(empty.hidden, true);
  for (const selected of ['gone', null]) {
    state.selectedCardId = selected;
    assert.doesNotThrow(() => api.refresh());
    assert.equal(pane.getAttribute('data-empty'), 'true', String(selected));
    assert.equal(empty.hidden, false);
    assert.equal(empty.textContent, StudioText('editorDock.entity.empty', { noun: StudioText('editorDock.nouns.card') }));
    assert.equal(doc.getElementById('card-inspector').hidden, true, 'stale inspector is hidden');
    assert.equal(doc.querySelector('.inspector-preview-wrap').hidden, true, 'stale preview is hidden');
    assert.equal(doc.querySelector('.customization-entity-name-text').textContent, StudioText('editorDock.entity.noneSelected', { noun: StudioText('editorDock.nouns.card') }));
    assert.equal(doc.getElementById('card-editor-rename').disabled, true);
    assert.equal(doc.getElementById('card-editor-balance').disabled, true);
    assert.equal(doc.querySelectorAll('#cards-grid .card-editor-edit-button').length, 0, 'no Edit on any tile');
  }
  const before = calls.length;
  doc.getElementById('card-editor-rename').disabled = false; doc.getElementById('card-editor-rename').click();
  assert.equal(calls.length, before, 'a forced click still cannot act on an invalid card');
  state.selectedCardId = 'b'; api.refreshEntity();
  assert.equal(pane.getAttribute('data-empty'), 'false');
  assert.equal(doc.getElementById('card-inspector').hidden, false);
  assert.equal(doc.querySelectorAll('#cards-grid [data-card-id="b"] .card-editor-edit-button').length, 1, 'an inspector render alone restores Edit');
}));

test('narrow screens switch between the library and the editor without losing the active card', () => withKitDom(dom => {
  const media = { matches: true, addEventListener() {} };
  const { api, doc, state } = fixture(dom, new Map(), { matchMedia: query => { media.query = query; return media; }, narrowQuery: '(max-width: 900px)' });
  assert.equal(media.query, '(max-width: 900px)');
  const body = doc.body, nav = doc.getElementById('customization-narrow-nav');
  const [library, editor] = nav.querySelectorAll('button');
  assert.ok(body.classList.contains('customize-narrow'));
  assert.ok(!body.classList.contains('customize-panel-editor'), 'the library is the default panel');
  assert.equal(library.textContent, StudioText('editorDock.narrow.library')); assert.equal(editor.textContent, StudioText('editorDock.narrow.cardEditor', { name: 'Alpha' }));
  assert.equal(library.getAttribute('aria-pressed'), 'true'); assert.equal(editor.getAttribute('aria-pressed'), 'false');
  assert.ok(doc.getElementById('customization-narrow-nav-items'), 'items get their own nav');
  // Selecting a tile only selects; it does not jump to the editor.
  state.selectedCardId = 'b'; api.refresh();
  assert.ok(!body.classList.contains('customize-panel-editor'));
  assert.equal(editor.textContent, StudioText('editorDock.narrow.cardEditor', { name: 'Beta' }));
  editor.click();
  assert.ok(body.classList.contains('customize-panel-editor'));
  assert.equal(editor.getAttribute('aria-pressed'), 'true');
  assert.equal(doc.activeElement, doc.getElementById('customization-entity-name'));
  library.click();
  assert.ok(!body.classList.contains('customize-panel-editor'));
  assert.equal(state.selectedCardId, 'b', 'returning keeps the active card');
  assert.equal(doc.activeElement.dataset.cardId, 'b', 'focus returns to the active tile');
  doc.querySelector('#cards-grid [data-card-id="b"] .card-editor-edit-button').click();
  assert.ok(body.classList.contains('customize-panel-editor'), 'Edit opens the editor panel');
  assert.ok(!doc.getElementById('card-editor-modal').open);
}));

test('the resizer is a named separator with Home and End limits and an understandable minimum', () => withKitDom(dom => {
  const { doc, stored } = fixture(dom);
  const resize = doc.getElementById('inspector-resizer');
  assert.equal(resize.getAttribute('role'), 'separator');
  assert.equal(resize.getAttribute('aria-label'), StudioText('editorDock.resizer.label'));
  assert.equal(resize.tabIndex, 0);
  const press = key => { const event = new dom.Event('keydown', { key, cancelable: true }); resize.dispatchEvent(event); return event; };
  assert.equal(press('Home').defaultPrevented, true);
  assert.equal(stored.get(storageKeys.inspectorWidth), '340');
  assert.equal(resize.getAttribute('aria-valuenow'), '340');
  assert.equal(resize.getAttribute('aria-valuetext'), '340 pixels, minimum 340');
  press('ArrowRight'); assert.equal(stored.get(storageKeys.inspectorWidth), '340', 'never below the minimum');
  press('End');
  assert.equal(stored.get(storageKeys.inspectorWidth), '780');
  assert.equal(resize.getAttribute('aria-valuetext'), '780 pixels, minimum 340');
  assert.equal(press('Tab').defaultPrevented, false, 'other keys pass through');
}));

test('repeated refresh, view and context changes build the header once and add no listeners', () => withKitDom(dom => {
  const { api, doc } = fixture(dom);
  const edit = doc.querySelector('#cards-grid .card-editor-edit-button');
  const navEditor = doc.querySelector('#customization-narrow-nav .customization-nav-editor');
  const listenerCount = node => [...node.listeners.values()].reduce((sum, list) => sum + list.length, 0);
  const before = [edit, navEditor, doc.getElementById('customization-view')].map(listenerCount);
  for (let run = 0; run < 5; run++) { api.refresh(); api.refreshEntity(); api.setView(['design', 'weights', 'decks', 'properties'][run % 4]); }
  api.setContext('items'); api.setContext('cards'); api.setView('properties');
  for (const id of ['customization-entity', 'customization-entity-name', 'customization-scope', 'customization-empty', 'customization-narrow-nav', 'customization-narrow-nav-items', 'inspector-card-preview', 'item-preview-host']) assert.equal(doc.querySelectorAll(`#${id}`).length, 1, id);
  assert.equal(doc.querySelectorAll('.inspector-preview-wrap').length, 1);
  assert.equal(doc.querySelectorAll('#cards-grid .card-editor-edit-button').length, 1);
  assert.equal(doc.querySelector('#cards-grid .card-editor-edit-button'), edit, 'the same Edit node is kept');
  assert.deepEqual([edit, navEditor, doc.getElementById('customization-view')].map(listenerCount), before);
}));

test('card name collapses the preview; there is no resize bar and only collapsed state persists', () => withKitDom(dom => {
  const stored = new Map();
  const first = fixture(dom, stored);
  const name = first.doc.getElementById('customization-entity-name');
  const body = first.doc.querySelector('.customization-preview-body');
  assert.equal(name.tagName, 'BUTTON', 'the whole name bar is the toggle');
  assert.equal(name.getAttribute('aria-expanded'), 'true');
  assert.equal(first.doc.querySelector('.customization-preview-resizer'), null, 'no resize bar');
  name.click();
  assert.equal(body.hidden, true, 'clicking the name collapses the preview');
  assert.equal(name.getAttribute('aria-expanded'), 'false');
  assert.deepEqual(JSON.parse(stored.get(storageKeys.entityPreview)), { collapsed: true });
  const again = fixture(dom, stored);
  assert.equal(again.doc.querySelector('.customization-preview-body').hidden, true, 'collapsed state survives a reload');
  again.doc.getElementById('customization-entity-name').click();
  assert.equal(again.doc.querySelector('.customization-preview-body').hidden, false, 'clicking again expands it');
  assert.equal(again.doc.querySelectorAll('.customization-preview-body').length, 1);
}));

test('outside Properties the column beside the card holds the view fields only when the composition root draws some', () => withKitDom(dom => {
  const requests = [];
  let draws = true;
  const renderContextFields = (view, container, cardId) => {
    requests.push([view, cardId]);
    if (!draws) return false;
    const row = dom.document.createElement('div'); row.className = 'context-row'; row.textContent = `${view}:${cardId}`;
    container.replaceChildren(row);
    return true;
  };
  const { api, doc, state } = fixture(dom, new Map(), { renderContextFields }, { scoreSummary: true });
  const context = doc.querySelector('.customization-context-fields');
  assert.ok(context, 'the container exists');
  assert.equal(context.closest('.customization-entity-details')?.parentNode, doc.querySelector('.inspector-preview-wrap'));
  assert.equal(context.getAttribute('role'), 'group');
  assert.equal(context.hidden, true, 'Properties keeps its own fields');
  assert.ok(!requests.some(([view]) => view === 'properties'), 'Properties never asks for context fields');
  api.setView('weights');
  assert.equal(context.hidden, false);
  assert.equal(context.getAttribute('aria-label'), StudioText('editorDock.contextFields.weights'));
  assert.equal(doc.querySelector('.customization-quick-fields').hidden, true);
  for (let run = 0; run < 4; run++) { api.refresh(); api.refreshEntity(); api.refreshContextFields(); }
  assert.equal(doc.querySelectorAll('.customization-context-fields').length, 1, 'one container');
  assert.equal(context.querySelectorAll('.context-row').length, 1, 'rows are rebuilt, never stacked');
  assert.equal(context.querySelector('.context-row').textContent, 'weights:a');
  state.selectedCardId = 'b'; api.refreshEntity();
  assert.equal(context.querySelector('.context-row').textContent, 'weights:b', 'follows the selected card');
  doc.getElementById('customization-entity-name').click();
  assert.equal(context.hidden, true, 'hidden while the preview is collapsed');
  doc.getElementById('customization-entity-name').click();
  assert.equal(context.hidden, false);
  draws = false; api.setView('design');
  assert.equal(context.hidden, true, 'hidden when the view has nothing to show');
  assert.equal(context.children.length, 0);
  draws = true; api.setView('decks');
  assert.equal(context.getAttribute('aria-label'), StudioText('editorDock.contextFields.decks'));
  api.setContext('items');
  assert.equal(context.hidden, true, 'cards only');
  api.setContext('cards'); state.selectedCardId = 'gone'; api.refresh();
  assert.equal(context.hidden, true, 'no fields without a valid card');
  api.setView('properties');
  assert.equal(context.hidden, true);
}));

test(
  'the dock requires a selectCard callback instead of writing the active card itself',
  () => withKitDom(dom =>
  {
    assert.throws(
      () => fixture(
        dom,
        new Map(),
        { selectCard: undefined },
      ),
      /requires ctx\.selectCard/,
    );
  }),
);

// The dock fixture with filters that hide the cards in hidden until Clear runs.
function filterNoteFixture(dom, hidden)
{
  let parts = null;

  function clearFilters(kind)
  {
    hidden.clear();
    parts.calls.push([FilterNoteFixture.ClearCall, kind]);
    parts.api.refresh();
  }

  parts = fixture(
    dom,
    new Map(),
    {
      isHiddenByFilters: (kind, id) => kind === GalleryKind.Cards && hidden.has(id),
      clearFilters,
    },
  );
  return parts;
}

// The notice shows one action while the card stays active and named in the banner.
function assertNoticeKeepsActiveCard({ doc, state }, note)
{
  assert.equal(
    note.hidden,
    false,
    'the banner says the active card is hidden',
  );
  const noticeText = note.querySelector(FilterNoteFixture.TextSelector).textContent;
  assert.ok(noticeText.includes(StudioText('editorDock.filterNote.text')));
  assert.equal(
    state.selectedCardId,
    FilterNoteFixture.ActiveCardId,
    'filters never change the active card',
  );
  const entityName = doc.getElementById(FilterNoteFixture.EntityNameId);
  const bannerName = entityName.querySelector(FilterNoteFixture.EntityNameTextSelector);
  assert.equal(
    bannerName.textContent,
    FilterNoteFixture.ActiveCardName,
    'the banner still shows the active card',
  );
  const clear = doc.getElementById(FilterNoteId.Clear);
  const clearLabel = clear.getAttribute(FilterNoteFixture.AriaLabelAttribute);
  assert.equal(clearLabel, FilterNoteFixture.ClearAriaLabel);
  assert.equal(
    note.querySelectorAll(FilterNoteFixture.ButtonSelector).length,
    1,
    'one action, no extra controls',
  );
}

// Clear asks the studio to clear the card filters, then hides the notice and focuses the tile.
function assertClearShowsActiveTile({ doc, state, calls }, note)
{
  doc.getElementById(FilterNoteId.Clear).click();
  const clearCalls = calls.filter(row => row[0] === FilterNoteFixture.ClearCall);
  assert.deepEqual(clearCalls, [[FilterNoteFixture.ClearCall, GalleryKind.Cards]]);
  assert.equal(
    note.hidden,
    true,
    'the notice goes once the tile is shown',
  );
  assert.equal(
    doc.activeElement?.dataset?.cardId,
    FilterNoteFixture.ActiveCardId,
    'focus lands on the active tile, not the page body',
  );
  assert.equal(state.selectedCardId, FilterNoteFixture.ActiveCardId);
}

test(
  'filters that hide the active card keep it active; one notice with Clear brings its tile back',
  () => withKitDom(dom =>
  {
    const hidden = new Set([FilterNoteFixture.ActiveCardId]);
    const dock = filterNoteFixture(dom, hidden);
    const {
      doc,
      state,
      api,
    } = dock;
    api.refresh();
    const note = doc.getElementById(FilterNoteId.Note);
    assertNoticeKeepsActiveCard(dock, note);
    assertClearShowsActiveTile(dock, note);
    // A visible active card, or no active card, shows no notice.
    hidden.add(FilterNoteFixture.OtherCardId);
    api.refresh();
    assert.equal(note.hidden, true);
    state.selectedCardId = null;
    hidden.add(null);
    api.refresh();
    assert.equal(note.hidden, true);
  }),
);

test('the pane toggle is an icon whose title and label say Undock or Dock and still toggles', () => withKitDom(dom => {
  const { api, doc } = fixture(dom);
  const toggle = doc.getElementById('customization-dock-toggle');
  assert.equal(toggle.title, StudioText('editorDock.pane.undock'));
  assert.equal(toggle.getAttribute('aria-label'), StudioText('editorDock.pane.undock'));
  assert.notEqual(toggle.textContent, StudioText('editorDock.pane.undock'));
  toggle.click();
  assert.equal(api.isDocked(), false);
  assert.equal(toggle.title, StudioText('editorDock.pane.dock'));
  assert.equal(toggle.getAttribute('aria-label'), StudioText('editorDock.pane.dock'));
}));

test('the Weights toolbar sits under the header row in Weights and returns home elsewhere', () => withKitDom(dom => {
  const { api, doc } = fixture(dom);
  const tab = doc.getElementById('tab-weights');
  const toolbar = doc.createElement('div');
  toolbar.className = 'weights-toolbar';
  tab.prepend(toolbar);
  api.setView('weights');
  const slot = doc.getElementById('customization-view-toolbar');
  assert.equal(toolbar.parentNode, slot);
  assert.equal(slot.hidden, false);
  const siblings = [...slot.parentNode.children];
  assert.equal(siblings[siblings.indexOf(slot) - 1].className, 'customization-toolbar');
  api.setView('properties');
  assert.equal(slot.hidden, true);
  assert.equal(toolbar.closest('#tab-weights'), tab);
}));

test('the undocked header is one line: name with a pencil, then Dock and Close icons with titles', () => withKitDom(dom => {
  const { api, doc } = fixture(dom);
  api.setDocked(false);
  api.edit('b');
  const head = doc.querySelector('.card-editor-modal-head');
  const [titleBar, actions] = [...head.children];
  assert.equal(titleBar.querySelector('h2').id, 'card-editor-modal-title');
  assert.ok(titleBar.querySelector('#card-editor-rename'));
  const dock = actions.querySelector('#card-editor-modal-dock');
  const close = actions.querySelector('#card-editor-modal-close');
  assert.equal(dock.title, StudioText('editorDock.modal.dock'));
  assert.equal(close.title, StudioText('editorDock.modal.close'));
  assert.equal(close.getAttribute('aria-label'), StudioText('editorDock.modal.close'));
  assert.notEqual(dock.textContent, StudioText('editorDock.modal.dock'));
  assert.equal(titleBar.querySelector('#card-editor-rename').title, StudioText('editorDock.modal.rename'));
}));

test('a dockHost puts the customization pane in the host and keeps it there across contexts', () => withKitDom(dom => {
  const host = dom.document.createElement('div');
  host.id = 'dock-host';
  const { api, doc } = fixture(dom, new Map(), { dockHost: () => host });
  const pane = host.children[0];
  assert.equal(pane.id, 'studio-customization-pane');
  assert.equal(pane.parentNode, host);
  api.setContext('items');
  assert.equal(pane.parentNode, host);
  api.setContext('cards');
  assert.equal(pane.parentNode, host);
  assert.equal(doc.getElementById('tab-cards').querySelector('#studio-customization-pane'), null);
  assert.equal(host.children.length, 1);
}));

test('without a dockHost the pane still sits beside the active gallery', () => withKitDom(dom => {
  const { doc } = fixture(dom, new Map(), { dockHost: () => null });
  assert.ok(doc.getElementById('tab-cards').querySelector('#studio-customization-pane'));
}));

test('with a dockHost the pane is docked whatever was saved, and the saved choice is kept', () => withKitDom(dom => {
  const host = dom.document.createElement('div');
  const stored = new Map([[CARD_EDITOR_DOCK_KEY, 'false']]);
  const { api } = fixture(dom, stored, { dockHost: () => host });
  assert.equal(api.isDocked(), true);
  assert.equal(host.children.length, 1);
  assert.equal(stored.get(CARD_EDITOR_DOCK_KEY), 'false');
}));

test('closing the modal puts the pane back in the dockHost and docks it again', () => withKitDom(dom => {
  const host = dom.document.createElement('div');
  const { api, doc } = fixture(dom, new Map(), { dockHost: () => host });
  const pane = host.children[0];
  api.setDocked(false);
  assert.notEqual(pane.parentNode, host);
  doc.querySelector('dialog').dispatchEvent(new dom.Event('close'));
  assert.equal(pane.parentNode, host);
  assert.equal(api.isDocked(), true);
}));

test('Edit and showProperties reveal the pane in the dock', () => withKitDom(dom => {
  const host = dom.document.createElement('div');
  const reveals = [];
  const { api } = fixture(dom, new Map(), {
    dockHost: () => host,
    revealInDock: () => reveals.push('reveal'),
  });
  api.showProperties();
  api.edit('b');
  assert.equal(reveals.length >= 2, true);
}));

test('redock re-places the pane after the dock host appears or goes away', () => withKitDom(dom => {
  const host = dom.document.createElement('div');
  let current = null;
  const { api, doc } = fixture(dom, new Map(), { dockHost: () => current });
  const pane = doc.getElementById('studio-customization-pane');
  assert.ok(doc.getElementById('tab-cards').querySelector('#studio-customization-pane'));
  current = host;
  api.redock();
  assert.equal(pane.parentNode, host);
  current = null;
  api.redock();
  assert.ok(doc.getElementById('tab-cards').querySelector('#studio-customization-pane'));
}));

const OLD_VIEW_IDS = ['properties', 'design', 'weights', 'decks', 'icons', 'rules', 'play'];
const viewTabIds = (doc) => doc.getElementById('studio-customization-pane')
  .querySelectorAll('.customization-view-tab')
  .map((tab) => tab.dataset.viewTab);
const viewOptionIds = (doc) => doc.getElementById('customization-view')
  .querySelectorAll('option')
  .map((option) => option.getAttribute('value'));
const withPlayHost = (dom, extra = {}) => fixture(dom, new Map(), extra);

function addPlayHost(dom)
{
  const section = dom.document.createElement('section');
  section.id = 'tab-play';
  const host = dom.document.createElement('div');
  host.id = 'play-game-host';
  section.append(host);
  dom.document.body.append(section);
  return host;
}

test('the Properties views are the same views in the same order as before the registry', () => withKitDom(dom => {
  const { api, doc } = fixture(dom);
  assert.deepEqual(viewTabIds(doc), OLD_VIEW_IDS);
  const playTab = doc.getElementById('studio-customization-pane').querySelector('[data-view-tab="play"]');
  assert.equal(playTab.hidden, true, 'Play has no host on this page');
  OLD_VIEW_IDS.forEach((id) => assert.equal(api.hasView(id), true, id));
  assert.equal(api.hasView('nothing'), false);
  assert.deepEqual(viewOptionIds(doc), OLD_VIEW_IDS);
  const labels = doc.getElementById('customization-view').querySelectorAll('option')
    .map((option) => option.textContent);
  assert.deepEqual(labels, OLD_VIEW_IDS.map((id) => StudioText(`editorDock.views.${id}`)));
}));

test('with a Play host the Play view is there, last, and holds the host', () => withKitDom(dom => {
  const { api, doc } = withPlayHost(dom, { document: dom.document });
  const host = addPlayHost(dom);
  api.refresh();
  assert.deepEqual(viewTabIds(doc), OLD_VIEW_IDS);
  api.setView('play');
  assert.equal(host.parentNode.dataset.customizationView, 'play');
}));

test('a view list from the registry decides which views exist', () => withKitDom(dom => {
  const views = [
    { id: 'properties', label: 'Properties' },
    { id: 'rules', label: 'Rules' },
  ];
  const { api, doc } = fixture(dom, new Map(), { featureViews: () => views });
  assert.deepEqual(viewTabIds(doc), ['properties', 'rules']);
  assert.deepEqual(viewOptionIds(doc), ['properties', 'rules']);
  assert.equal(api.hasView('play'), false);
  assert.equal(api.hasView('rules'), true);
  assert.doesNotThrow(() => api.setView('play'));
  assert.equal(api.getView(), 'properties', 'the view stays');
  assert.equal(doc.getElementById('customization-view').querySelectorAll('option')[1].textContent, 'Rules');
}));

test('a saved view that the registry no longer has opens Properties', () => withKitDom(dom => {
  const stored = new Map([[storageKeys.customizationView, 'play']]);
  const { api } = fixture(dom, stored, { featureViews: () => [{ id: 'properties', label: 'Properties' }] });
  assert.equal(api.getView(), 'properties');
}));

test('syncViews drops a view that left the list and gives its element back to its place', () => withKitDom(dom => {
  const withSelector = (id) => ({ id, label: id, selector: id === 'play' ? '#play-game-host' : null });
  const state = { list: OLD_VIEW_IDS.map(withSelector) };
  const { api } = fixture(dom, new Map(), { featureViews: () => state.list });
  const host = addPlayHost(dom);
  api.refresh();
  api.setView('play');
  assert.equal(host.parentNode.dataset.customizationView, 'play');
  state.list = state.list.filter((entry) => entry.id !== 'play');
  api.syncViews();
  assert.deepEqual(viewTabIds(dom.document), OLD_VIEW_IDS.filter((id) => id !== 'play'));
  assert.equal(api.getView(), 'properties', 'the open view that left gives way to Properties');
  assert.equal(host.parentNode.id, 'tab-play', 'the host is back where it came from');
  state.list = OLD_VIEW_IDS.map(withSelector);
  api.syncViews();
  assert.deepEqual(viewTabIds(dom.document), OLD_VIEW_IDS);
  api.setView('play');
  assert.equal(host.parentNode.dataset.customizationView, 'play');
}));

test('syncViews with the same list changes nothing', () => withKitDom(dom => {
  const list = OLD_VIEW_IDS.map((id) => ({ id, label: id }));
  const { api, doc } = fixture(dom, new Map(), { featureViews: () => list });
  const before = doc.getElementById('studio-customization-pane').querySelectorAll('.customization-view-tab');
  api.syncViews();
  const after = doc.getElementById('studio-customization-pane').querySelectorAll('.customization-view-tab');
  assert.deepEqual(after, before);
}));

test('a view whose element the page lacks has its tab hidden, one the Studio hands over has not', () => withKitDom(dom => {
  const { doc } = fixture(dom);
  const tab = (id) => doc.getElementById('studio-customization-pane').querySelector(`[data-view-tab="${id}"]`);
  assert.equal(tab('design').hidden, false, 'its element is on the page');
  assert.equal(tab('decks').hidden, false, 'the Studio hands its element over');
  assert.equal(tab('play').hidden, true, 'its element is not on the page');
}));

test('asking for a view the pane does not have goes to the resolver, never throws, keeps the view', () => withKitDom(dom => {
  const asked = [];
  const stored = new Map();
  const { api } = fixture(dom, stored, {
    featureViews: () => [{ id: 'properties', label: 'Properties' }, { id: 'rules', label: 'Rules' }],
    resolveView: id => asked.push(id),
  });
  api.setView('rules');
  stored.delete(storageKeys.customizationView);
  api.setView('play');
  api.setView('weights');
  assert.deepEqual(asked, ['play', 'weights']);
  assert.equal(api.getView(), 'rules');
  assert.equal(stored.has(storageKeys.customizationView), false, 'nothing was saved');
}));

test('a view that leaves the list is left for Properties without overwriting the saved view', () => withKitDom(dom => {
  const key = storageKeys.customizationView;
  const stored = new Map([[key, 'play']]);
  const state = { list: OLD_VIEW_IDS.map((id) => ({ id, label: id })) };
  const { api } = fixture(dom, stored, { featureViews: () => state.list });
  assert.equal(api.getView(), 'play');
  state.list = state.list.filter((entry) => entry.id !== 'play');
  api.syncViews();
  assert.equal(api.getView(), 'properties');
  assert.equal(stored.get(key), 'play', 'the choice made by hand is kept for the next start');
}));

function roomsView(dom)
{
  const node = dom.document.createElement('div');
  node.id = 'rooms-host';
  const toolbar = dom.document.createElement('div');
  toolbar.className = 'rooms-toolbar';
  node.append(toolbar);
  const entityHost = dom.document.createElement('div');
  // Studio's element sits in the page; the factory puts the test's one there the first time.
  const attached = () =>
  {
    if (!node.parentNode)
    {
      dom.document.body.append(node);
    }
    return node;
  };
  return {
    node,
    toolbar,
    entityHost,
    attached,
    entry: {
      id: 'rooms',
      label: 'Rooms',
      factory: 'roomsFactory',
      toolbar: '.rooms-toolbar',
      hostsEntity: true,
      contextLabel: 'Rooms fields',
      scope: 'room',
    },
  };
}

test('a view only the registry describes gets its element, toolbar, scope and label from data', () => withKitDom(dom => {
  const rooms = roomsView(dom);
  const { api, doc } = fixture(dom, new Map(), {
    featureViews: () => [{ id: 'properties', label: 'Properties' }, rooms.entry],
    viewFactories: { roomsFactory: () => rooms.attached() },
    renderContextFields: () => false,
  }, { scoreSummary: true });
  api.setView('rooms');
  assert.equal(rooms.node.parentNode.dataset.customizationView, 'rooms');
  assert.equal(doc.getElementById('studio-customization-pane').getAttribute('data-scope'), 'room');
  const slot = doc.getElementById('customization-view-toolbar');
  assert.equal(rooms.toolbar.parentNode, slot, 'its toolbar sits under the header row');
  assert.equal(slot.hidden, false);
  assert.equal(doc.querySelector('.customization-context-fields').getAttribute('aria-label'), 'Rooms fields');
  api.setView('properties');
  assert.equal(slot.hidden, true);
  assert.equal(rooms.toolbar.closest('#rooms-host'), rooms.node, 'the toolbar went home');
}));

test('a view the registry says hosts the entity keeps it, and gives it back on leaving', () => withKitDom(dom => {
  const rooms = roomsView(dom);
  const { api, doc } = fixture(dom, new Map(), {
    featureViews: () => [{ id: 'properties', label: 'Properties' }, rooms.entry],
    viewFactories: { roomsFactory: () => rooms.attached() },
  });
  api.setView('rooms');
  api.setEntityHost(rooms.entityHost);
  assert.ok(rooms.entityHost.children.length > 0, 'the card header moved into the host');
  api.setView('properties');
  assert.equal(rooms.entityHost.children.length, 0, 'leaving the view releases it');
  assert.ok(doc.getElementById('customization-entity'));
}));
