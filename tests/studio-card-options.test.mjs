// The card editor lists the game's own choices, not only the values loaded cards hold.
// Cases come from tests/fixtures/studio-card-options.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CARD_RARITIES } from '../src/model/schemas.js';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-card-options.json', import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
await import('../tools/score-studio/studio/cardEdit.js');
const { PickerKindOf } = await import('../tools/score-studio/studio/cardModel.js');

test('the game lists every rarity the fixture names', () =>
{
  assert.deepEqual([...CARD_RARITIES], fixture.rarities);
});

test('the picker reads a smash card as Smash and an attack card as Attack', () =>
{
  for (const [kind, card] of Object.entries(fixture.pickerKinds))
  {
    assert.equal(PickerKindOf(card), kind, kind);
  }
});

test('a stored Card Type wins over the maneuver tag', () =>
{
  const { card, kind } = fixture.storedKinds.attackWithSmashTag;
  assert.equal(PickerKindOf(card), kind);
});
