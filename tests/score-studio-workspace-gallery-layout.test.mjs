// The gallery's Group and Filter in the well: a center tab group hides its frame and tabs only
// when every tab is a gallery section that hides, so a docked pane beside one stays reachable.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
await import('../tools/score-studio/studio/cardEdit.js');
const { HidesWholeGroup } = await import(
  '../tools/score-studio/studio/workspace/gallery/galleryLayout.js'
);

const CARDS = 'C:card';
const DECKS = 'C:deck';
const OTHER_PANE = 'playtest';
const hidesCards = kind => kind === 'card';
const hidesAll = () => true;

test('a group of only hidden sections hides whole', () =>
{
  assert.equal(HidesWholeGroup([CARDS], hidesCards), true);
  assert.equal(HidesWholeGroup([CARDS, DECKS], hidesAll), true);
});

test('a group with a shown section or another pane keeps its tabs', () =>
{
  assert.equal(HidesWholeGroup([CARDS, DECKS], hidesCards), false);
  assert.equal(HidesWholeGroup([CARDS, OTHER_PANE], hidesAll), false);
});
