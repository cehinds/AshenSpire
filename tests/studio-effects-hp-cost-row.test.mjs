// The Effects list shows every effect, the HP cost included, and its rows price the HP cost
// part once: no effect is hidden and the card total is not counted twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= {
  search: '',
  pathname: '/',
  href: 'http://localhost/',
};
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const { DefaultEffectDeps, EffectRows } = await import(
  '../tools/score-studio/studio/workspace/inspector/effectsViewModel.js'
);

const FIXTURE_PATH = fileURLToPath(
  new URL('./fixtures/studio-effects-hp-cost-row.json', import.meta.url),
);
const ROOT_PATH = fileURLToPath(new URL('../', import.meta.url));
const TEXT_ENCODING = 'utf8';
const Case = JSON.parse(readFileSync(FIXTURE_PATH, TEXT_ENCODING));
const packCards = JSON.parse(readFileSync(ROOT_PATH + Case.cardsFile, TEXT_ENCODING));

// Points as numbers, so the rows can be added up.
const numericDeps = {
  ...DefaultEffectDeps,
  formatScore: (value) => value,
};

function hpCostRowsTotal(card)
{
  return EffectRows(card, numericDeps)
    .filter((row) => row.op === Case.hpCostOp)
    .reduce((sum, row) => sum + row.points.text, 0);
}

function hpCostPart(card)
{
  return DefaultEffectDeps.scoreOf(card).parts[Case.hpCostPart] || 0;
}

test('the reported card lists its HP cost beside its damage', () =>
{
  const rows = EffectRows(Case.reportedCard, numericDeps);
  assert.equal(rows.length, Case.reportedRows.length);
  Case.reportedRows.forEach((expected, position) =>
  {
    const row = rows[position];
    assert.equal(row.index, expected.index);
    assert.equal(row.op, expected.op);
    assert.equal(row.target, expected.target);
    assert.equal(row.nonlethal, expected.nonlethal);
    if (expected.count !== undefined)
    {
      assert.equal(row.count.value, expected.count);
    }
  });
});

test('the HP cost row prices the whole HP cost part', () =>
{
  const card = Case.reportedCard;
  assert.ok(hpCostPart(card) !== 0, 'the HP cost has a price');
  assert.ok(Math.abs(hpCostRowsTotal(card) - hpCostPart(card)) < Case.tolerance);
});

test('two HP costs share the part by amount, each at its own index', () =>
{
  const card = Case.twoCostsCard;
  const rows = EffectRows(card, numericDeps);
  assert.deepEqual(rows.map((row) => row.index), card.effects.map((effect, index) => index));
  const hpRows = rows.filter((row) => row.op === Case.hpCostOp);
  const part = hpCostPart(card);
  hpRows.forEach((row, position) =>
  {
    const expected = part * Case.twoCostsShares[position];
    assert.ok(Math.abs(row.points.text - expected) < Case.tolerance, `share ${position}`);
  });
});

test('every core card: one row per effect, and the HP cost rows add up to its HP cost part', () =>
{
  let hpCostCards = 0;
  for (const card of packCards)
  {
    const rows = EffectRows(card, numericDeps);
    const effects = card.effects || [];
    assert.deepEqual(rows.map((row) => row.index), effects.map((effect, index) => index), card.id);
    assert.ok(Math.abs(hpCostRowsTotal(card) - hpCostPart(card)) < Case.tolerance, card.id);
    hpCostCards += effects.some((effect) => effect.op === Case.hpCostOp)
      ? 1
      : 0;
  }
  assert.ok(hpCostCards > 0, 'at least one core card has an HP cost');
});
