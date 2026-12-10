// The Effects list shows every effect, the HP cost included, and its rows price the HP cost
// part once: no effect is hidden and the card total is not counted twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import Case from './fixtures/studio-effects-hp-cost-row.json' with { type: 'json' };
import packCards from '../games/ashenspire/packs/core/cards.json' with { type: 'json' };
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= Case.location;
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const { DefaultEffectDeps, EffectRows } = await import(
  '../tools/score-studio/studio/workspace/inspector/effectsViewModel.js'
);

const { titles, messages } = Case;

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

function indexesOf(card)
{
  return (card.effects || []).map((effect, index) => index);
}

function isClose(actual, expected)
{
  return Math.abs(actual - expected) < Case.tolerance;
}

test(titles.reported, () =>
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

test(titles.priced, () =>
{
  const card = Case.reportedCard;
  assert.ok(hpCostPart(card) !== 0, messages.hasPrice);
  assert.ok(isClose(hpCostRowsTotal(card), hpCostPart(card)));
});

test(titles.shared, () =>
{
  const card = Case.twoCostsCard;
  const rows = EffectRows(card, numericDeps);
  assert.deepEqual(rows.map((row) => row.index), indexesOf(card));
  const hpRows = rows.filter((row) => row.op === Case.hpCostOp);
  const part = hpCostPart(card);
  hpRows.forEach((row, position) =>
  {
    const expected = part * Case.twoCostsShares[position];
    assert.ok(isClose(row.points.text, expected), messages.share + position);
  });
});

test(titles.everyCard, () =>
{
  let hpCostCards = 0;
  for (const card of packCards)
  {
    const rows = EffectRows(card, numericDeps);
    assert.deepEqual(rows.map((row) => row.index), indexesOf(card), card.id);
    assert.ok(isClose(hpCostRowsTotal(card), hpCostPart(card)), card.id);
    hpCostCards += (card.effects || []).some((effect) => effect.op === Case.hpCostOp)
      ? 1
      : 0;
  }
  assert.ok(hpCostCards > 0, messages.someCard);
});
