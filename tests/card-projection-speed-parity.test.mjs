// The cold-picker speed-ups must answer exactly as the paths they replace.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataClone } from '../engine/kernel/gameConfig.js';
import { FastDataClone } from '../src/model/gameDataClone.js';
import {
  ProjectCardMechanicalValues,
  CreateCardUpgradeProjectionScope,
} from '../src/model/cardMechanicalProjection.js';
import { registries } from './helpers/fixcore-combat-rules.mjs';

const SharedLeaf = { amount: 2 };
const CyclicRecord = { name: 'cycle' };
CyclicRecord.self = CyclicRecord;
const CloneCases = [
  {
    label: 'plain record',
    value: { id: 'a', tags: ['x', 'y'], effects: [{ op: 'damage', amount: 3 }] },
  },
  { label: 'comment key', value: { $comment: 'note', amount: 1 } },
  { label: 'shared reference', value: { first: SharedLeaf, second: SharedLeaf } },
  { label: 'array hole', value: { list: [1, , 3] } },
  { label: 'non-finite number', value: { amount: Infinity } },
  { label: 'undefined value', value: { amount: undefined } },
  { label: 'reserved key', value: JSON.parse('{"__proto__": {"bad": true}}') },
  { label: 'cycle', value: CyclicRecord },
  { label: 'function', value: { run: () => 1 } },
];

function CloneOutcome(clone, value)
{
  try
  {
    return { value: clone(value) };
  }
  catch (error)
  {
    return { error: error.message, path: error.path };
  }
}

function ProbeView(result)
{
  return JSON.stringify({ card: result.card, values: result.values, tokens: result.tokens });
}

test('FastDataClone answers exactly as dataClone, errors and paths included', () =>
{
  for (const { label, value } of CloneCases)
  {
    const expected = CloneOutcome(dataClone, value);
    assert.deepEqual(CloneOutcome(FastDataClone, value), expected, label);
  }
  for (const id of registries.cards.ids())
  {
    const card = registries.cards.get(id);
    const expected = CloneOutcome(dataClone, card);
    assert.deepEqual(CloneOutcome(FastDataClone, card), expected, id);
  }
});

test('a probe cache hit returns what a fresh projection of the same card returns', () =>
{
  const sharedScope = CreateCardUpgradeProjectionScope();
  for (const id of registries.cards.ids())
  {
    const card = registries.cards.get(id);
    const shared = { registries, projectionScope: sharedScope };
    const first = ProjectCardMechanicalValues({ ...card }, shared);
    const hit = ProjectCardMechanicalValues({ ...card }, shared);
    const fresh = ProjectCardMechanicalValues(
      { ...card },
      { registries, projectionScope: CreateCardUpgradeProjectionScope() },
    );
    assert.equal(ProbeView(hit), ProbeView(first), id);
    assert.equal(ProbeView(hit), ProbeView(fresh), id);
  }
});

test('an own __proto__ field on a card is still refused as a reserved key', () =>
{
  const card = registries.cards.get([...registries.cards.ids()][0]);
  const malformed = { ...card, ...JSON.parse('{"__proto__": {"bad": true}}') };
  const scopes = [
    {},
    { projectionScope: CreateCardUpgradeProjectionScope() },
  ];
  for (const scope of scopes)
  {
    assert.throws(
      () => ProjectCardMechanicalValues(malformed, { registries, ...scope }),
      /reserved object key/,
    );
  }
});
