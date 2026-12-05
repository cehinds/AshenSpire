// The card footer word comes from the Card Type stored on the card, and no shipped core card's
// footer changed. Cases are in tests/fixtures/card-type-footer.json and card-footer-labels.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { combatCardType } from '../src/model/playingCard.js';
import { ReadResolvedContent } from '../tools/lib/content-templates.mjs';

const HERE = import.meta.url;
const readJson = path => JSON.parse(readFileSync(fileURLToPath(new URL(path, HERE)), 'utf8'));
const fixture = readJson('./fixtures/card-type-footer.json');
const before = readJson('./fixtures/card-footer-labels.json');
const CORE_CARDS_PATH = 'games/ashenspire/packs/core/cards.json';
const packRows = ReadResolvedContent(CORE_CARDS_PATH);

for (const testCase of fixture.cases)
{
  test(testCase.name, () =>
  {
    assert.equal(combatCardType(testCase.card), testCase.footer);
  });
}

test('every shipped core card prints the footer word it printed before', () =>
{
  const rows = Array.isArray(packRows)
    ? packRows
    : packRows.cards;
  assert.equal(rows.length, before.labels.length);
  rows.forEach((row, index) =>
  {
    const card = row.definition ?? row;
    assert.equal(combatCardType(card), before.labels[index], card.id);
  });
});
