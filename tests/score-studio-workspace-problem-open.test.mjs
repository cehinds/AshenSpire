// The Errors tab: a deck-rule row names its deck and the input that fixes it, and opens it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/score-studio-deck-rules.json', import.meta.url), 'utf8'),
);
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
const { ProblemItems } = await import(
  '../tools/score-studio/studio/workspace/hosted/problemItems.js'
);
const { MakeProblemRowOpen } = await import(
  '../tools/score-studio/studio/workspace/hosted/problemOpen.js'
);

function deckItems()
{
  state.cards = [];
  state.customDecks = [structuredClone(fixture.errors.deck)];
  return ProblemItems();
}

test('a deck-rule problem names its deck and the input that fixes it', () =>
{
  const shown = deckItems().map(({ path, text, target }) => ({ path, text, target }));
  assert.deepEqual(shown, fixture.errors.expected);
});

test('pressing a deck-rule row opens its deck and focuses the field', () => withKitDom((dom) =>
{
  const calls = [];
  StudioUi.deckListPanelUi = {
    open: deckId => calls.push(['open', deckId]),
    focusRule: fieldId =>
    {
      calls.push(['focus', fieldId]);
      return true;
    },
  };
  const [item] = deckItems();
  const row = dom.document.createElement('div');
  MakeProblemRowOpen(row, item);
  row.click();
  const { deckId, fieldId } = item.target;
  assert.deepEqual(calls, [['open', deckId], ['focus', fieldId]]);
  assert.equal(row.getAttribute('role'), 'button');
}));

test('a problem with no target stays plain text', () => withKitDom((dom) =>
{
  const row = dom.document.createElement('div');
  MakeProblemRowOpen(row, { text: 'plain' });
  assert.equal(row.getAttribute('role'), null);
}));
