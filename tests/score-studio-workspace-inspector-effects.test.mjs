// The Effects section's adapter (docs/design/studio-mockup-port.md, task 3.6b): the card's
// effects as the rows the mockup draws, and what + Add offers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STUDIO_URL = '../tools/score-studio/';
const readText = path => readFileSync(
  fileURLToPath(new URL(STUDIO_URL + path, import.meta.url)),
  'utf8',
);
const inspector = JSON.parse(readText('studio/workspace/config/inspector.json'));
const words = JSON.parse(readText('studioText/workspaceInspector.json'));

const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const model = await import('../tools/score-studio/studio/workspace/inspector/effectsViewModel.js');
const choices = await import('../tools/score-studio/studio/workspace/inspector/featureChoices.js');

const STATUS_WEIGHTS = { frail: 5, vulnerable: 4 };
const fixtureChips = [
  { count: 2, total: 10, title: '5 per stack x 2 = +10' },
  { count: 1, total: 4, title: '4 per stack x 1 = +4' },
  { count: 6, total: 6, title: '1 per 1 x 6 = +6' },
  { count: 3, shared: true },
];

const hpCostChip = { count: 2, total: -6, title: '3 per 1 x 2 = -6' };
const zeroChip = { count: 1, total: 0, title: '0' };

function deps(changes = {})
{
  return {
    scoreOf: () => ({ parts: {}, face: {} }),
    rowsOf: def => def.effects
      .filter(effect => effect.op !== 'loseHp')
      .map(() => ({ sign: 1 })),
    chipsOf: () => fixtureChips,
    hpCostOf: def => def.effects
      .filter(effect => effect.op === 'loseHp')
      .map((effect, position) => ({ sign: 1, chip: position === 0 ? hpCostChip : zeroChip })),
    faceAmountOf: () => undefined,
    formatScore: value => (value > 0 ? `+${value}` : String(value)),
    statusWeightOf: status => STATUS_WEIGHTS[status],
    statusIds: () => Object.keys(STATUS_WEIGHTS),
    tipOf: (kind, id) => `${kind}:${id}`,
    ...changes,
  };
}

function frailCard(effects)
{
  return {
    id: 'fixture.frail',
    effects: effects ?? [
      { op: 'applyStatus', target: 'enemy', status: 'frail', stacks: 2 },
      { op: 'applyStatus', target: 'enemy', status: 'vulnerable', stacks: 1 },
    ],
  };
}

test('a status effect is a row with its name, stacks, target and points', () =>
{
  const [frail, vulnerable] = model.EffectRows(frailCard(), deps());
  assert.equal(frail.kind, 'status');
  assert.equal(frail.id, 'frail');
  assert.equal(frail.name, 'Frail');
  assert.deepEqual(
    [frail.count.field, frail.count.value, frail.count.editable],
    ['stacks', 2, true],
  );
  assert.equal(frail.target, 'enemy');
  assert.equal(frail.targetText, 'Enemy');
  assert.equal(frail.multiplier, 1);
  assert.equal(frail.points.text, '+10');
  assert.equal(frail.tip, 'status:frail');
  assert.equal(vulnerable.points.text, '+4');
});

test('the HP cost is a row too, with its index and the HP cost score', () =>
{
  const card = frailCard([
    { op: 'damage', target: 'enemy', amount: 5 },
    { op: 'loseHp', target: 'self', amount: 2, nonlethal: true },
  ]);
  const rows = model.EffectRows(card, deps());
  assert.deepEqual(rows.map(row => [row.index, row.op]), [[0, 'damage'], [1, 'loseHp']]);
  assert.equal(rows[0].points.text, '+10');
  assert.equal(rows[1].count.value, 2);
  assert.equal(rows[1].target, 'self');
  assert.equal(rows[1].points.text, '-6');
});

test('a row after the HP cost keeps its own score and index', () =>
{
  const card = frailCard([
    { op: 'loseHp', target: 'self', amount: 3 },
    { op: 'applyStatus', target: 'enemy', status: 'frail', stacks: 2 },
  ]);
  const rows = model.EffectRows(card, deps());
  assert.deepEqual(rows.map(row => row.index), [0, 1]);
  assert.equal(rows[0].points.text, '-6');
  assert.equal(rows[1].points.text, '+10');
});

test('the rows total what the card total counts: the HP cost is priced once', () =>
{
  const card = frailCard([
    { op: 'damage', target: 'enemy', amount: 5 },
    { op: 'loseHp', target: 'self', amount: 2 },
    { op: 'loseHp', target: 'self', amount: 1 },
  ]);
  const rows = model.EffectRows(card, deps());
  const points = rows.map(row => Number(row.points.text));
  assert.deepEqual(points, [10, -6, 0]);
  assert.equal(points.reduce((sum, value) => sum + value, 0), 4);
});

test('another op counts its amount, as the face prints it', () =>
{
  const card = frailCard([{ op: 'damage', target: 'enemy', amount: 4 }]);
  const own = model.EffectRows(card, deps())[0];
  assert.equal(own.kind, 'effect');
  assert.equal(own.count.field, 'amount');
  assert.equal(own.count.value, 4);
  const onFace = model.EffectRows(card, deps({ faceAmountOf: () => 9 }))[0];
  assert.equal(onFace.count.value, 9);
});

test('a formula count has no number to edit; an effect without a count has none', () =>
{
  const formula = frailCard([{ op: 'damage', target: 'enemy', amount: { formula: 'x' } }]);
  const [row] = model.EffectRows(formula, deps());
  assert.equal(row.count.editable, false);
  assert.equal(row.count.value, null);
  const plain = frailCard([{ op: 'swapRows', target: 'enemy' }]);
  assert.equal(model.EffectRows(plain, deps())[0].count, null);
});

test('an effect with no target keeps none; a row sharing its score says so', () =>
{
  const card = frailCard([
    { op: 'draw', amount: 1 },
    { op: 'damage', target: 'enemy', amount: 1 },
    { op: 'damage', target: 'enemy', amount: 2 },
    { op: 'damage', target: 'enemy', amount: 3 },
  ]);
  const rows = model.EffectRows(card, deps());
  assert.equal(rows[0].target, null);
  assert.equal(rows[0].targetText, '');
  assert.equal(rows[3].points.shared, true);
  assert.equal(rows[3].points.text, words.effects.shared);
});

test('a row that hurts you shows a negative multiplier', () =>
{
  const rows = model.EffectRows(
    frailCard(),
    deps({ rowsOf: () => [{ sign: -1 }, { sign: 1 }] }),
  );
  assert.equal(model.MultiplierText(rows[0].multiplier), '×-1');
  assert.equal(model.MultiplierText(rows[1].multiplier), '×1');
});

test('no card has no rows; the status choices carry the weight as a hint', () =>
{
  assert.deepEqual(model.EffectRows(null, deps()), []);
  const [frail] = model.StatusChoices(deps());
  assert.equal(frail.value, 'frail');
  assert.equal(frail.hint, '+5/stack');
});

test('every target the card can take has short words', () =>
{
  const targets = model.TargetChoices();
  assert.ok(targets.length >= 4);
  for (const target of targets)
  {
    assert.equal(target.label, words.effects.targets[target.value], target.value);
  }
});

test('+ Add offers the wanted kinds, the recent ones first', () =>
{
  const groups = {
    Effects: [['effect:damage', 'Damage'], ['effect:block', 'Block']],
    Statuses: [['status:frail', 'Status: frail']],
    Tags: [['tag:school:fire', 'Fire'], ['kw:exhaust', 'Keyword: exhaust']],
  };
  const fake = { groupsOf: () => groups, recentOf: () => ['status:frail', 'tag:school:fire'] };
  const forEffects = choices.FeatureChoices(inspector.effects.addPrefixes, fake);
  assert.deepEqual(
    forEffects.map(choice => choice.value),
    ['status:frail', 'effect:damage', 'effect:block'],
  );
  assert.equal(forEffects[0].hint, 'recent');
  assert.equal(forEffects[1].hint, '');
  const forTags = choices.FeatureChoices(inspector.tagsSection.addPrefixes, fake);
  assert.deepEqual(
    forTags.map(choice => choice.value),
    ['tag:school:fire', 'kw:exhaust'],
  );
});

test('the config has no repeated top-level key, and the Effects words exist', () =>
{
  const keys = [...readText('studio/workspace/config/inspector.json')
    .matchAll(/^ {2}"([^"]+)":/gm)].map(match => match[1]);
  assert.equal(new Set(keys).size, keys.length);
  for (const key of ['add', 'addTip', 'none', 'removed', 'added', 'stacksTip', 'targetTip'])
  {
    assert.ok(words.effects[key], key);
  }
  for (const key of Object.keys(inspector.effects.kinds))
  {
    assert.ok(words.effects.details[key] || key === 'effect', key);
  }
});

test('the details an effect does not hold have a label, words for both kinds and a reason', () =>
{
  assert.deepEqual(inspector.effects.fixedDetails, ['duration', 'trigger', 'condition']);
  for (const id of inspector.effects.fixedDetails)
  {
    assert.ok(words.effects.details[id], id);
    for (const part of ['Status', 'Effect', 'Tip'])
    {
      assert.ok(words.effects.fixed[`${id}${part}`], `${id}${part}`);
    }
  }
});

test('an added effect that helps you starts on self, one that hurts starts on the card target', async () =>
{
  const { NewEffect } = await import('../tools/score-studio/studio/featureDefaults.js');
  const enemyCard = { tags: ['target:enemy'], effects: [{ op: 'damage', target: 'enemy', amount: 1 }] };
  for (const op of ['block', 'heal', 'gainWard', 'gainBarrier', 'restorePoise'])
  {
    assert.equal(NewEffect(enemyCard, op).target, 'self', op);
  }
  assert.equal(NewEffect(enemyCard, 'damage').target, 'enemy');
});

test('Gain Ward is scored as block, so its row shows the points the card gets for it', async () =>
{
  const { EFFECT_SCORE_KEYS } = await import('../tools/score-studio/studio/featureText.js');
  assert.equal(EFFECT_SCORE_KEYS.gainWard.part, 'block');
});
