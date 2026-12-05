// Where a section's keys sit in a card's JSON text, so the </> button can select them.
import test from 'node:test';
import assert from 'node:assert/strict';

const model = await import('../tools/score-studio/studio/workspace/code/codeModel.js');
const TEXT = JSON.stringify(
  {
    id: 'core.fixtureCard',
    name: 'Strike',
    class: 'colorless',
    rarity: 'common',
    cost: 1,
    effects: [{ op: 'damage', amount: 6 }],
    tags: ['martial'],
  },
  null,
  2,
);

test('the keys of a section are found line by line', () =>
{
  const range = model.KeyLineRange(TEXT, ['class', 'rarity', 'cost']);
  assert.equal(range.startLine, 4);
  assert.equal(range.endLine, 6);
  assert.equal(TEXT.slice(range.start, range.end).startsWith('  "class"'), true);
  assert.equal(TEXT.slice(range.start, range.end).endsWith('"cost": 1,'), true);
});

test('a key with a nested value takes all its lines', () =>
{
  const range = model.KeyLineRange(TEXT, ['effects']);
  const selected = TEXT.slice(range.start, range.end);
  assert.equal(selected.includes('"amount": 6'), true);
  assert.equal(selected.endsWith('],'), true);
});

test('keys far apart are all inside the selection', () =>
{
  const range = model.KeyLineRange(TEXT, ['rarity', 'tags']);
  const selected = TEXT.slice(range.start, range.end);
  assert.equal(range.startLine, 5);
  assert.equal(selected.startsWith('  "rarity"'), true);
  assert.equal(selected.includes('"tags"'), true);
});

test('none of the keys is there', () =>
{
  assert.equal(model.KeyLineRange(TEXT, ['upgrades']), null);
});
