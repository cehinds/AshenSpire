// Scoring layers (scoring.layers): a layer switched off zeroes its weights before scoring,
// and with every layer on every score is exactly what it was without the section.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  CombatPower,
  RankOf,
  ScoreCard,
  ScoreItem,
} from '../src/model/combatPower.js';
import {
  ClearCustomScoring,
  GetActiveScoring,
  SetCustomScoring,
  ValidateScoringConfig,
} from '../src/model/activeScoring.js';
import {
  IsScoringLayerOn,
  SCORING_LAYERS_KEY,
  ScoringLayerIds,
  WithScoringLayers,
} from '../src/model/scoringLayers.js';
import { scoring as shippedScoring } from '../src/content/generated/scoring.js';

const CASES_PATH = fileURLToPath(new URL('./fixtures/scoring-layers-cases.json', import.meta.url));
const CASES = JSON.parse(readFileSync(CASES_PATH, 'utf8'));
const RARITY_LAYER = 'rarity';
const RANK_LAYER = 'rank';

function WithoutLayers(scoring)
{
  const copy = { ...scoring };
  delete copy[SCORING_LAYERS_KEY];
  return copy;
}

function WithLayerOff(scoring, layerId)
{
  const layers = scoring[SCORING_LAYERS_KEY];
  return {
    ...scoring,
    [SCORING_LAYERS_KEY]: {
      ...layers,
      [layerId]: {
        ...layers[layerId],
        enabled: false,
      },
    },
  };
}

// Every shipped card and item scored, combat-powered and ranked under one table, as one string.
function ShippedScores(scoring, cardFaces, itemSet)
{
  const cards = Object.entries(cardFaces).map(([id, face]) =>
  {
    const scored = ScoreCard(face, scoring);
    const combatPower = CombatPower(scored.raw, face.rarity, scoring);
    return [
      id,
      scored,
      combatPower,
      RankOf(combatPower, scoring),
    ];
  });
  const items = itemSet.items.map((item) =>
  {
    const scored = ScoreItem(item, scoring, itemSet.rules);
    return [
      `${item.kind}:${item.id}`,
      scored,
      RankOf(scored.cp, scoring),
    ];
  });
  return JSON.stringify({
    cards,
    items,
  });
}

test('scoring layers: every shipped layer is on, so every shipped score is unchanged', async () =>
{
  const { measureCards, itemFaces } = await import('../tools/combat-power-report.mjs');
  const cardFaces = measureCards();
  const itemSet = itemFaces();
  assert.ok(Object.keys(cardFaces).length > 0);
  assert.ok(itemSet.items.length > 0);
  for (const id of ScoringLayerIds(shippedScoring))
  {
    assert.equal(IsScoringLayerOn(shippedScoring, id), true, `shipped layer ${id} is on`);
  }
  const withLayers = ShippedScores(shippedScoring, cardFaces, itemSet);
  const withoutLayers = ShippedScores(WithoutLayers(shippedScoring), cardFaces, itemSet);
  assert.equal(withLayers, withoutLayers);
});

test('scoring layers: rarity off makes CP equal raw, and on restores the discount', () =>
{
  const { raw, rarities } = CASES.rarityProbe;
  const rarityOff = WithLayerOff(shippedScoring, RARITY_LAYER);
  let discounted = 0;
  for (const rarity of rarities)
  {
    assert.equal(CombatPower(raw, rarity, rarityOff), raw, `${rarity} off`);
    const onPower = CombatPower(raw, rarity, shippedScoring);
    assert.equal(onPower, CombatPower(raw, rarity, WithoutLayers(shippedScoring)), `${rarity} on`);
    discounted += onPower < raw
      ? 1
      : 0;
  }
  assert.ok(discounted > 0, 'at least one probed rarity has a discount while the layer is on');
});

test('scoring layers: the active table applies an off layer to default-argument scoring', () =>
{
  const { raw, rarities } = CASES.rarityProbe;
  const result = SetCustomScoring(WithLayerOff(structuredClone(shippedScoring), RARITY_LAYER));
  try
  {
    assert.deepEqual(result.errors, []);
    for (const rarity of rarities)
    {
      assert.equal(CombatPower(raw, rarity), raw, rarity);
    }
    const active = GetActiveScoring();
    assert.equal(WithScoringLayers(active), active);
  }
  finally
  {
    ClearCustomScoring();
  }
});

test('scoring layers: rank off ranks every combat power at most Rank 1', () =>
{
  const rankOff = WithLayerOff(shippedScoring, RANK_LAYER);
  for (const combatPower of CASES.rankProbeCombatPowers)
  {
    assert.ok(RankOf(combatPower, rankOff) <= CASES.rankOffMaxRank, `cp ${combatPower}`);
  }
  const topPower = CASES.rankProbeCombatPowers.at(-1);
  assert.ok(RankOf(topPower, shippedScoring) > CASES.rankOffMaxRank, 'rank on keeps higher ranks');
});

test('scoring layers: a path, wildcard or not, only sets fields that already exist', () =>
{
  const { table, expected } = CASES.wildcard;
  const before = structuredClone(table);
  const patched = WithScoringLayers(table);
  assert.notEqual(patched, table);
  assert.deepEqual(
    {
      group: patched.group,
      list: patched.list,
    },
    expected,
  );
  assert.equal(patched.absent, undefined);
  assert.deepEqual(table, before, 'the source table is not mutated');
  assert.equal(patched.group.beta, table.group.beta, 'an object no path changes is shared');
  assert.equal(patched.group.gamma.nested, table.group.gamma.nested);
  assert.equal(patched[SCORING_LAYERS_KEY], table[SCORING_LAYERS_KEY]);
});

test('scoring layers: all on returns the same table; a patched table is not patched again', () =>
{
  assert.equal(WithScoringLayers(shippedScoring), shippedScoring);
  assert.equal(WithScoringLayers(WithoutLayers(shippedScoring)).costs, shippedScoring.costs);
  const rarityOff = WithLayerOff(shippedScoring, RARITY_LAYER);
  const patched = WithScoringLayers(rarityOff);
  assert.notEqual(patched, rarityOff);
  assert.equal(WithScoringLayers(patched), patched);
  assert.equal(patched.costs, shippedScoring.costs, 'sections no off layer names are shared');
  assert.notEqual(patched.rarity, shippedScoring.rarity);
  assert.equal(IsScoringLayerOn(rarityOff, RARITY_LAYER), false);
  assert.equal(IsScoringLayerOn(rarityOff, 'no-such-layer'), true);
});

function DiscountedRarity(raw)
{
  return CASES.rarityProbe.rarities.find((rarity) =>
    CombatPower(raw, rarity, shippedScoring) < raw);
}

test('scoring layers: WithScoringLayers is uncached, so in-place edits and flips are seen', () =>
{
  const { raw } = CASES.rarityProbe;
  const rarity = DiscountedRarity(raw);
  const table = structuredClone(shippedScoring);
  const layers = table[SCORING_LAYERS_KEY];
  layers[RANK_LAYER].enabled = false;
  const first = WithScoringLayers(table);
  assert.notEqual(WithScoringLayers(table), first, 'each call builds a fresh copy');
  assert.equal(WithScoringLayers(first), first, 'a layered copy is not patched again');
  table.rarity.discount[rarity] += 1;
  assert.equal(CombatPower(raw, rarity, table), CombatPower(raw, rarity, shippedScoring) - 1);
  layers[RARITY_LAYER].enabled = false;
  assert.equal(CombatPower(raw, rarity, table), raw, 'rarity flipped off: CP is raw');
  layers[RARITY_LAYER].enabled = true;
  layers[RANK_LAYER].enabled = true;
  assert.equal(WithScoringLayers(table), table, 'all on again: the table itself');
});

test('scoring layers: GetActiveScoring keeps its layered copy until the active table changes', () =>
{
  const { raw } = CASES.rarityProbe;
  const rarity = DiscountedRarity(raw);
  assert.equal(GetActiveScoring(), GetActiveScoring(), 'shipped: the same table');
  try
  {
    SetCustomScoring(WithLayerOff(structuredClone(shippedScoring), RARITY_LAYER));
    const rarityOff = GetActiveScoring();
    assert.equal(GetActiveScoring(), rarityOff, 'a layer off: the copy is reused');
    assert.equal(CombatPower(raw, rarity), raw);
    const rarityOffTable = WithLayerOff(structuredClone(shippedScoring), RARITY_LAYER);
    SetCustomScoring(WithLayerOff(rarityOffTable, RANK_LAYER));
    const bothOff = GetActiveScoring();
    assert.notEqual(bothOff, rarityOff, 'a new active table: a new copy');
    assert.ok(RankOf(CASES.rankProbeCombatPowers.at(-1)) <= CASES.rankOffMaxRank);
  }
  finally
  {
    ClearCustomScoring();
  }
  assert.equal(GetActiveScoring(), shippedScoring, 'cleared: the shipped table again');
});

test('scoring layers: validation rejects a malformed layers section and accepts a valid one', () =>
{
  for (const { layers, error } of CASES.invalidLayers)
  {
    const errors = ValidateScoringConfig({
      ...shippedScoring,
      [SCORING_LAYERS_KEY]: layers,
    });
    assert.ok(errors.includes(error), `${error} in ${JSON.stringify(errors)}`);
  }
  for (const layers of CASES.validLayers)
  {
    const errors = ValidateScoringConfig({
      ...shippedScoring,
      [SCORING_LAYERS_KEY]: layers,
    });
    assert.deepEqual(errors, [], JSON.stringify(layers));
  }
  assert.deepEqual(ValidateScoringConfig(WithoutLayers(shippedScoring)), []);
});
