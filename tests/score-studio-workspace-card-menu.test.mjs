// The workspace card menu's Apply template entry: where it sits, what its pick menu lists, and
// that picking a template reaches Studio's apply action (which confirms in a modal).
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const { state, StudioUi } = await import('../tools/score-studio/studio/studioState.js');
const { CardMenuItems } = await import(
  '../tools/score-studio/studio/workspace/inspector/cardMenu.js'
);
const { PickMenuEntries } = await import(
  '../tools/score-studio/studio/workspace/inspector/cardDeckMenu.js'
);
const { StudioText } = await import('../tools/score-studio/studioText.js');
const { ApplyTemplateTo } = await import(
  '../tools/score-studio/studio/paneActionHandlers.js'
);

const CARD = { id: 'fixture.card', name: 'Fixture' };
const TEMPLATE = { id: 'template.fixture', name: 'Fixture template' };
const APPLY_LABEL = StudioText('workspaceInspector.menu.applyTemplate');
const SAVE_LABEL = StudioText('editorDock.cardMenu.saveTemplate');
const APPLY_NAME = 'apply';
const HEAD_COUNT = 1;
const NO_TEMPLATES_TEXT = StudioText('editorDock.paneActions.noTemplates');

function selectCard(templates)
{
  state.cards = [CARD];
  state.selectedCardId = CARD.id;
  StudioUi.cardTemplatesUi = { workingCopy: () => templates };
}

function fakeNode(log)
{
  return new Proxy(function node() {}, {
    get: (target, name) => (name === 'then' || typeof name === 'symbol'
      ? undefined
      : fakeNode(log)),
    apply: (target, self, args) =>
    {
      log.push(...args.filter(value => typeof value === 'string'));
      return fakeNode(log);
    },
    set: (target, name, value) =>
    {
      log.push(String(value));
      return true;
    },
  });
}

test('Apply template sits right after Save as template', () =>
{
  selectCard([]);
  const labels = CardMenuItems(CARD, null, false).map(item => item.label);
  assert.ok(labels.includes(SAVE_LABEL), 'Save as template is in the menu');
  assert.equal(labels[labels.indexOf(SAVE_LABEL) + 1], APPLY_LABEL);
});

test('with no saved templates the pick menu says so', () =>
{
  selectCard([]);
  const entries = PickMenuEntries(CARD, APPLY_NAME);
  assert.equal(entries.length, HEAD_COUNT + 1);
  assert.equal(entries[HEAD_COUNT].label, NO_TEMPLATES_TEXT);
  assert.equal(entries[HEAD_COUNT].run, undefined);
});

test('picking a template opens the apply confirm for that template', () =>
{
  selectCard([TEMPLATE]);
  const entries = PickMenuEntries(CARD, APPLY_NAME);
  assert.equal(entries[HEAD_COUNT].label, TEMPLATE.name);
  const log = [];
  const fakeDocument = {
    body: fakeNode(log),
    createElement: () => fakeNode(log),
    createTextNode: text => fakeNode([text]),
  };
  const previous = globalThis.document;
  globalThis.document = fakeDocument;
  try
  {
    entries[HEAD_COUNT].run();
  }
  finally
  {
    globalThis.document = previous;
  }
  assert.ok(
    log.some(text => text.includes(TEMPLATE.name)),
    'the confirm modal names the picked template',
  );
});

test('a confirmed apply changes the card it was picked for, not the selected one', () =>
{
  const target = { id: 'fixture.target', name: 'Target', type: 'skill' };
  const other = { id: 'fixture.other', name: 'Other', type: 'skill' };
  const template = { ...TEMPLATE, card: { type: 'attack' } };
  state.cards = [target, other];
  state.selectedCardId = other.id;
  const previous = globalThis.document;
  globalThis.document = {
    getElementById: () => fakeNode([]),
    querySelector: () => fakeNode([]),
    querySelectorAll: () => [],
  };
  try
  {
    ApplyTemplateTo(target, template);
    // The draft save is deferred; the test has no storage to write it to.
    clearTimeout(StudioUi.draftTimer);
  }
  finally
  {
    globalThis.document = previous;
  }
  assert.equal(target.type, template.card.type, 'the picked card took the template');
  assert.equal(other.type, 'skill', 'the selected card is untouched');
  assert.equal(state.selectedCardId, other.id, 'the selection is given back');
});
