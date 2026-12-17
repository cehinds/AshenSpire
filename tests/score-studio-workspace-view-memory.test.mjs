// What the workspace keeps across a reload: the gallery's ticked types and the kind the Inspector
// shows. Stored values that are not known are dropped, never trusted.
import test from 'node:test';
import assert from 'node:assert/strict';

const STUDIO = '../tools/score-studio/studio/workspace/';
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/', hostname: 'localhost' };
const { KnownShownTypes } = await import(`${STUDIO}gallery/galleryShownMemory.js`);
const { ValidInspectedKind } = await import(`${STUDIO}inspector/inspectedKindMemory.js`);

const KNOWN_TYPES = ['loadout', 'deck', 'class', 'card', 'item'];

test('stored ticks keep only the types the filter knows', () =>
{
  assert.deepEqual(
    KnownShownTypes({ shown: ['card', 'item', 'gone'], known: KNOWN_TYPES }, KNOWN_TYPES),
    ['card', 'item'],
  );
});

test('stored ticks that are not a list mean nothing was stored', () =>
{
  assert.equal(KnownShownTypes(null, KNOWN_TYPES), null);
  assert.equal(KnownShownTypes('card', KNOWN_TYPES), null);
});

test('an empty stored list is a real choice: nothing ticked', () =>
{
  assert.deepEqual(KnownShownTypes({ shown: [], known: KNOWN_TYPES }, KNOWN_TYPES), []);
});

test('the Inspector kind comes back only when it is a known kind', () =>
{
  assert.equal(ValidInspectedKind('items', 'cards'), 'items');
  assert.equal(ValidInspectedKind('decks', 'cards'), 'cards');
  assert.equal(ValidInspectedKind(null, 'cards'), 'cards');
});

test('a list stored before the Class kind shows Classes, and keeps what was unticked', () =>
{
  const before = ['loadout', 'card'];
  assert.deepEqual(KnownShownTypes(before, KNOWN_TYPES), ['loadout', 'card', 'class']);
});

test('once the memory knows Classes, unticking them sticks', () =>
{
  const saved = { shown: ['card'], known: KNOWN_TYPES };
  assert.deepEqual(KnownShownTypes(saved, KNOWN_TYPES), ['card']);
});
