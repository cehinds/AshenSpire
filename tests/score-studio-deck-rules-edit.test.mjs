// The deck rules edit model: what a deck overrides, resetting a field, and the checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DeckWithRules,
  ResetRuleField,
  RuleFieldId,
  RulesOver,
  RulesProblems,
  SetAllowedClasses,
  SetRarityLimit,
  SetRuleField,
} from '../tools/score-studio/deckRulesModel.js';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/score-studio-deck-rules.json', import.meta.url), 'utf8'),
);
const { baseline } = fixture;
const blankToUndefined = value => value ?? undefined;

test('a number set on a deck overrides that field only, and blank goes back to the default', () =>
{
  for (const row of fixture.overrides)
  {
    const [field, value] = row.set;
    const own = SetRuleField(row.own, field, blankToUndefined(value));
    assert.deepEqual(own, row.expectedOwn, row.name);
    assert.deepEqual(RulesOver(baseline, own), row.expectedEffective, row.name);
  }
});

test('resetting a field drops only that override', () =>
{
  for (const row of fixture.resets)
  {
    assert.deepEqual(ResetRuleField(row.own, row.field), row.expectedOwn);
  }
});

test('rarity limits override as one map and drop when they match the default again', () =>
{
  for (const row of fixture.rarity)
  {
    const own = SetRarityLimit(row.own, baseline, row.rarity, blankToUndefined(row.value));
    assert.deepEqual(own, row.expectedOwn, row.name);
  }
});

test('allowed classes override as a list and drop when they match the default again', () =>
{
  for (const row of fixture.classes)
  {
    assert.deepEqual(SetAllowedClasses(row.own, baseline, row.ids), row.expectedOwn);
  }
});

test('a deck with no own rules has no rules key', () =>
{
  const deck = {
    id: 'deck_one',
    rules: { minSize: 2 },
  };
  assert.deepEqual(DeckWithRules(deck, {}), { id: 'deck_one' });
  assert.deepEqual(DeckWithRules(deck, { maxSize: 9 }).rules, { maxSize: 9 });
});

test('the smallest deck may not pass the largest, and no number is below the least or partial', () =>
{
  for (const row of fixture.problems)
  {
    assert.deepEqual(RulesProblems(row.rules), row.expected, row.name);
  }
});

test('each rule break names the input that fixes it', () =>
{
  for (const row of fixture.focus)
  {
    assert.equal(RuleFieldId(row.break), row.id);
  }
});
