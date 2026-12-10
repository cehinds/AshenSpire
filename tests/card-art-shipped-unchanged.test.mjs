// Shipped card art does not change: no core card carries the plain art tags yet.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ReadRepoText } from './helpers/keyed-repo.mjs';
import { proceduralDefinitionArt } from '../src/ui/cardArtComposition.js';
import { balance } from '../src/content/balance.js';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-art-shipped.json', import.meta.url), 'utf8'));
const cards = JSON.parse(readFileSync(new URL(`../${fixture.cardsFile}`, import.meta.url), 'utf8'));

function withTagArt(tagArt)
{
  return { balance: { cardArt: { ...balance.cardArt, tagArt } } };
}

test('no shipped card carries a plain art tag', () =>
{
  const artTags = new Set(Object.values(balance.cardArt.tagArt).flatMap((byTag) => Object.keys(byTag)));
  const plain = [...artTags].filter((tag) => fixture.plainArtTags.includes(tag));
  assert.deepEqual(plain.sort(), [...fixture.plainArtTags].sort());
  const carrying = cards.filter((card) => (card.tags || []).some((tag) => plain.includes(tag)));
  assert.equal(carrying.length, 0);
});

test('every shipped card draws the same art with the shipped tag art as without it', () =>
{
  assert.ok(cards.length > 0);
  for (const card of cards)
  {
    const shipped = proceduralDefinitionArt(card, { registries: withTagArt(balance.cardArt.tagArt) });
    const bare = proceduralDefinitionArt(card, { registries: withTagArt({}) });
    assert.deepEqual(shipped?.componentArt?.sprites ?? null, bare?.componentArt?.sprites ?? null);
  }
});

test('the game reads the same tag art the Studio JSON holds', () =>
{
  const source = JSON.parse(ReadRepoText(REPO_ROOT, fixture.cardArtSource));
  assert.deepEqual(balance.cardArt.tagArt, source.tagArt);
});
