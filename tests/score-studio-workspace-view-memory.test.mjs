// What the workspace keeps across a reload: the gallery's ticked types and the kind the Inspector
// shows. Stored values that are not known are dropped, never trusted.
import test from 'node:test';
import assert from 'node:assert/strict';

const STUDIO = '../tools/score-studio/studio/workspace/';
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/', hostname: 'localhost' };
const { KnownShownTypes } = await import(`${STUDIO}gallery/galleryShownMemory.js`);
const { ValidInspectedKind } = await import(`${STUDIO}inspector/inspectedKindMemory.js`);

const KNOWN_TYPES = ['loadout', 'deck', 'card', 'item'];

test('stored ticks keep only the types the filter knows', () =>
{
  assert.deepEqual(KnownShownTypes(['card', 'item', 'gone'], KNOWN_TYPES), ['card', 'item']);
});

test('stored ticks that are not a list mean nothing was stored', () =>
{
  assert.equal(KnownShownTypes(null, KNOWN_TYPES), null);
  assert.equal(KnownShownTypes('card', KNOWN_TYPES), null);
});

test('an empty stored list is a real choice: nothing ticked', () =>
{
  assert.deepEqual(KnownShownTypes([], KNOWN_TYPES), []);
});

test('the Inspector kind comes back only when it is a known kind', () =>
{
  assert.equal(ValidInspectedKind('items', 'cards'), 'items');
  assert.equal(ValidInspectedKind('decks', 'cards'), 'cards');
  assert.equal(ValidInspectedKind(null, 'cards'), 'cards');
});
