import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PlanCardPool, PlanCardPoolInputs, Apportion, NormalisePercent, MeasurePoolShape, PoolCounts, CardMechanicalSignature } from '../src/model/cardPoolPlan.js';
import { ScoreCard, CombatPower, CardName } from '../src/model/combatPower.js';
import { scoring as shippedScoring } from '../src/content/generated/scoring.js';
import { CARD_TYPES, GenerateFace } from '../src/model/cardGenerator.js';
import { cardCombatPower } from '../src/content/generated/combatPower.js';
import { ReadResolvedContent } from '../tools/lib/content-templates.mjs';
import { RenderPoolForm, ReadPoolForm, UpdatePoolSums } from '../tools/score-studio/cardPoolForm.js';
import { withModalDom } from './helpers/dom.mjs';

const coreCards = ReadResolvedContent('games/ashenspire/packs/core/cards.json');
const coreShape = () => MeasurePoolShape(coreCards, { rankOf: (c) => cardCombatPower[c.id]?.rank ?? 0 });

test('card pool plan: largest-remainder rounding adds up exactly and spreads an all-zero group evenly', () => {
  assert.deepEqual(Apportion({ a: 1, b: 1, c: 1 }, 10), { a: 4, b: 3, c: 3 });
  assert.deepEqual(Apportion({ a: 47, b: 39, c: 14 }, 106), { a: 50, b: 41, c: 15 });
  assert.deepEqual(Apportion({ a: 0, b: 0 }, 5), { a: 3, b: 2 });
  for (let n = 0; n < 40; n++) assert.equal(Object.values(Apportion({ x: 3, y: 5, z: 11 }, n)).reduce((s, v) => s + v, 0), n);
  assert.deepEqual(NormalisePercent({ a: 1, b: 2 }), { a: 33, b: 67 });
});

test('card pool plan: today\'s Core pool shape is measured as the defaults', () => {
  const shape = coreShape();
  assert.equal(shape.total, coreCards.length);
  assert.equal(Object.values(shape.perSchool).reduce((s, v) => s + v, 0), coreCards.length);
  for (const group of ['rarity', 'rank', 'sp', 'mp', 'type', 'range', 'effects']) assert.equal(Object.values(shape[group]).reduce((s, v) => s + v, 0), 100, group);
  assert.ok(shape.allowedStatuses.includes('weak') && shape.allowedEffects.includes('poise'));
});

test('card pool plan: counts match the totals exactly; per-school counts win over total', () => {
  const opts = { ...coreShape(), total: 7 };
  const { count, inputs } = PlanCardPoolInputs(opts);
  assert.equal(count, coreCards.length, 'per-school counts set the card count');
  const counts = PoolCounts(inputs);
  for (const [school, n] of Object.entries(opts.perSchool)) assert.equal(counts.school[school] || 0, n, school);
  for (const [camp, n] of Object.entries(opts.perCamp)) assert.equal(counts.camp[camp] || 0, n, camp);
  const rarity = Apportion(opts.rarity, count, ['common', 'uncommon', 'rare']);
  for (const [r, n] of Object.entries(rarity)) assert.equal(counts.rarity[r] || 0, n, r);
  assert.equal(inputs.filter((t) => t.keyword).length, Math.round(count * opts.keywordOdds / 100));
  assert.equal(inputs.filter((t) => t.drawback).length, Math.round(count * opts.drawbackOdds / 100));
  assert.ok(inputs.every((t) => t.camp !== 'martial' || t.mp === 0), 'martial cards cost no MP');
  // magic cards take the real schools first
  const realSchools = count - opts.perSchool.none;
  assert.equal(inputs.filter((t) => t.camp === 'magic' && t.school === 'none').length, Math.max(0, opts.perCamp.magic - realSchools));
  const plain = PlanCardPoolInputs({ total: 30, rarity: { common: 1 }, rank: { 2: 1 }, seed: 4 });
  assert.equal(plain.count, 30, 'total is used when no per-school count is set');
  assert.ok(plain.inputs.every((t) => t.rarity === 'common' && t.rank === 2));
  assert.ok(plain.inputs.filter((t) => t.camp === 'martial').every((t) => t.school === 'none'));
  assert.ok(plain.inputs.filter((t) => t.camp === 'magic').every((t) => t.school !== 'none'));
});

test('card pool plan: every planned card lands on its target and the plan is deterministic by seed', () => {
  const opts = { ...coreShape(), seed: 'abc' };
  const a = PlanCardPool(opts), b = PlanCardPool(structuredClone(opts));
  assert.deepEqual(a.cards, b.cards);
  assert.equal(a.cards.length, a.count);
  assert.equal(new Set(a.cards.map((c) => c.id)).size, a.cards.length);
  a.inputs.forEach((t, i) => { const { face, cp, wanted } = GenerateFace(t); assert.equal(wanted, a.targets[i]); assert.equal(CombatPower(ScoreCard(face).raw, t.rarity), cp); });
  assert.equal(a.misses, a.cards.filter((c) => c._cpMiss !== undefined).length);
  const other = PlanCardPool({ ...opts, seed: 'xyz' });
  assert.notDeepEqual(other.cards.map((c) => c.name), a.cards.map((c) => c.name));
});

test('card pool plan: schools go only to magic and hybrid cards; extra school counts turn martial cards magic', () => {
  const plan = PlanCardPool({ perSchool: { fire: 6, frost: 4 }, perCamp: { martial: 10 }, rarity: { common: 1 }, rank: { 1: 1 }, seed: 2 });
  assert.equal(plan.count, 10);
  assert.equal(plan.martialToMagic, 10, 'all ten martial cards became magic to hold ten schools');
  for (const [i, t] of plan.inputs.entries()) {
    if (t.school !== 'none') assert.notEqual(t.camp, 'martial', 'no martial card has a school');
    const tags = plan.cards[i].tags;
    if (t.camp === 'martial') assert.ok(!tags.some((x) => x.startsWith('damage:') || x.startsWith('school:')), 'a martial card has no element tag');
    if (tags.some((x) => x.startsWith('damage:'))) assert.ok(tags.some((x) => x.startsWith('school:')), 'an element tag comes with its school');
  }
  const mixed = PlanCardPool({ perSchool: { fire: 3, none: 7 }, perCamp: { martial: 8, magic: 2 }, seed: 2 });
  assert.equal(mixed.martialToMagic, 1);
  assert.equal(mixed.inputs.filter((t) => t.camp === 'martial').length, 7);
  assert.ok(mixed.inputs.filter((t) => t.camp === 'martial').every((t) => t.school === 'none'));
});

test('card pool plan: SP and MP percentages stay exact on low-rank mixed pools without raising costs', () => {
  const typeShares = [20, 25, 20, 0, 0, 35];
  const typeWeights = Object.fromEntries(CARD_TYPES.map((kind, index) => [kind, typeShares[index] ?? 0]));
  const plan = PlanCardPool({
    cls: 'colorless',
    seed: '1',
    perSchool: { fire: 25, frost: 25, lightning: 0, force: 10, decay: 15, divine: 25, illusion: 0, earth: 0, alteration: 0, none: 50 },
    perCamp: { martial: 60, magic: 60, hybrid: 30 },
    rarity: { common: 70, uncommon: 25, rare: 5 },
    rank: { 0: 90, 1: 10, 2: 0, 3: 0, 4: 0, 5: 0 },
    sp: { 0: 10, 1: 70, 2: 10, 3: 10 },
    mp: { 0: 50, 1: 40, 2: 9, 3: 1 },
    type: typeWeights,
    range: { melee: 70, reach: 30 },
    effects: { 1: 70, 2: 20, 3: 10 },
    keywordOdds: 10,
    drawbackOdds: 5,
    areaOdds: 10,
  });
  const countBy = (list, read) => list.reduce((counts, item) => {
    const key = String(read(item));
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
  assert.deepEqual(countBy(plan.cards, (c) => c.staminaCost), { 0: 15, 1: 105, 2: 15, 3: 15 });
  const casterCards = plan.cards.filter((_, index) => plan.inputs[index].camp !== 'martial');
  assert.deepEqual(countBy(casterCards, (c) => c.manaCost), { 0: 50, 1: 40, 2: 9, 3: 1 });
  assert.equal(plan.misses, 0);
});

test('card pool plan: maxSameName and avoidCostDuplicates prevent duplicate names and cost-only clones', () => {
  const plan = PlanCardPool({
    cls: 'colorless',
    seed: '1',
    perSchool: { fire: 25, divine: 15 },
    perCamp: { magic: 40 },
    rarity: { common: 100 },
    rank: { 0: 90, 1: 10 },
    sp: { 0: 25, 1: 50, 2: 25 },
    mp: { 0: 50, 1: 50 },
    type: { attack: 60, skill: 40 },
    range: { melee: 70, reach: 30 },
    effects: { 1: 80, 2: 20 },
    allowedEffects: ['block', 'draw', 'heal', 'poise'],
    allowedStatuses: ['burn', 'ward', 'vulnerable'],
    allowedKeywords: ['exhaust', 'ethereal'],
    areaOdds: 15,
    maxSameName: 1,
    avoidCostDuplicates: true,
  });
  assert.ok(plan.cards.length > 0);
  const nameCounts = new Map();
  const signatures = new Set();
  for (const card of plan.cards) {
    const key = card.name.trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
    const sig = CardMechanicalSignature(card);
    assert.equal(signatures.has(sig), false, `duplicate mechanical card (cost-only clone): ${card.name} (${sig})`);
    signatures.add(sig);
  }
  assert.ok((nameCounts.get('flame touch') || 0) <= 1, 'at most one Flame Touch');
  for (const [name, count] of nameCounts.entries()) {
    assert.equal(count, 1, `duplicate card name found: ${name} (${count})`);
  }
  assert.equal(plan.cards.length + plan.skippedDuplicates, plan.requestedCount);
});

test('card naming conventions support elementFirst, descriptive, costTier, and custom templates', () => {
  const face = {
    rarity: 'rare',
    camp: 'spell',
    type: 'attack',
    sp: 2,
    mp: 1,
    dmg: 10,
    hits: 1,
    blk: 0,
    poise: 0,
    statuses: [['burn', 2, 'enemy']],
    kw: [],
    tags: ['camp:spell', 'maneuver:casting', 'school:fire', 'damage:fire', 'range:melee'],
    draw: 0,
    heal: 0,
    loseHp: 0,
    discard: 0,
    restoreSp: 0,
    restoreMp: 0,
    cleanse: 0,
    counter: 0,
    reflect: 0,
    pull: 0,
    move: 0,
    holdOne: 0,
    boost: 0,
    cull: 0,
    shuffle: 0,
    copy: 0,
  };
  const withConvention = (convention, template) => {
    const s = structuredClone(shippedScoring);
    delete s.naming.card.limit;
    s.naming.card.convention = convention;
    if (template) s.naming.card.template = template;
    return s;
  };
  assert.match(CardName(face, 0, withConvention('standard')), /^Greater Searing Flame Touch/);
  assert.match(CardName(face, 0, withConvention('elementFirst')), /^Greater Flame Searing Touch/);
  assert.match(CardName(face, 0, withConvention('descriptive')), /^Greater Flame Touch of Searing/);
  assert.match(CardName(face, 0, withConvention('costTier')), /^Grand Greater Searing Flame Touch/);
  assert.match(CardName(face, 0, withConvention('custom', '{cost} {element} {base}')), /^Grand Flame Touch$/);
});

test('cardPoolForm renders and round-trips naming convention and duplicate limits', () => withModalDom(() => {
  const root = document.createElement('div');
  const defaults = {
    ...coreShape(),
    mode: 'replaceGenerated',
    maxSameName: 1,
    avoidCostDuplicates: true,
    namingConvention: 'standard',
    namingTemplate: '',
  };
  const ctx = { maxRank: 5, classes: ['colorless', 'reaver'], statuses: ['burn', 'ward'] };
  root.innerHTML = RenderPoolForm(defaults, ctx);
  document.body.append(root);
  UpdatePoolSums(root, 5, ctx);
  assert.equal(root.querySelector('#gen-naming-template-wrap').hidden, true);
  let read = ReadPoolForm(root, 5, ctx);
  assert.equal(read.maxSameName, 1);
  assert.equal(read.avoidCostDuplicates, true);
  assert.equal(read.namingConvention, 'standard');

  root.querySelector('#gen-max-same-name').value = '2';
  root.querySelector('#gen-avoid-cost-duplicates').checked = false;
  root.querySelector('#gen-naming-convention').value = 'custom';
  root.querySelector('#gen-naming-template').value = '{element} {base} of {effect}';
  UpdatePoolSums(root, 5, ctx);
  assert.equal(root.querySelector('#gen-naming-template-wrap').hidden, false);
  read = ReadPoolForm(root, 5, ctx);
  assert.equal(read.maxSameName, 2);
  assert.equal(read.avoidCostDuplicates, false);
  assert.equal(read.namingConvention, 'custom');
  assert.equal(read.namingTemplate, '{element} {base} of {effect}');
}));
