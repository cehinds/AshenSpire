// The workspace inspector (docs/design/studio-mockup-port.md, tasks 3.5 and 3.6a): the adapter
// that turns a Studio card into the mockup's rows, and the config the header and sections read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import signedCase from './fixtures/score-studio-systems.json' with { type: 'json' };
import { balance } from '../src/content/balance.js';
const STUDIO_URL = '../tools/score-studio/';
const readJson = (path) => JSON.parse(readFileSync(
  fileURLToPath(new URL(STUDIO_URL + path, import.meta.url)),
  'utf8',
));
const featureTable = readJson('studio/features/features.json');
const inspector = readJson('studio/workspace/config/inspector.json');
const sectionTools = readJson('studio/workspace/config/sectionTools.json');

const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const { BlankCardDefaults } = await import('../tools/score-studio/studio/cardCommands.js');
const model = await import('../tools/score-studio/studio/workspace/inspector/cardViewModel.js');

const OPTIONS = {
  'edit-class': [
    { value: 'colorless', label: 'Colorless' },
    { value: 'reaver', label: 'Reaver' },
  ],
  'edit-rarity': [
    { value: 'common', label: 'Common' },
    { value: 'rare', label: 'Rare' },
  ],
  'edit-target': [
    { value: 'enemy', label: 'Enemy' },
    { value: 'self', label: 'Self' },
  ],
};
const FIXTURE_CP = 7;
const FIXTURE_COSTS = { stamina: 2, mana: 1 };
const deps = {
  optionsOf: selectId => OPTIONS[selectId] ?? [],
  scoreOf: () => ({ cp: FIXTURE_CP + 0.4 }),
  costsOf: () => FIXTURE_COSTS,
};

const POWER_RULES = balance.combatRules.power;
const POWER_FIELD = POWER_RULES.durationField;

function fixtureCard(changes = {})
{
  return {
    id: 'fixture.card',
    ...BlankCardDefaults(),
    name: 'Fixture strike',
    class: 'reaver',
    rarity: 'rare',
    _edited: false,
    ...changes,
  };
}

test('the view model reads the header: name, CP, class and type words', () =>
{
  const view = model.CardViewModel(fixtureCard(), deps);
  assert.equal(view.id, 'fixture.card');
  assert.equal(view.name, 'Fixture strike');
  assert.equal(view.cp, FIXTURE_CP);
  assert.deepEqual(view.className, { value: 'reaver', text: 'Reaver' });
  assert.equal(view.typeName.value, 'skill');
});

test('a card at CP 0 keeps its zero and a card with no score has none', () =>
{
  const zero = model.CardViewModel(fixtureCard(), { ...deps, scoreOf: () => ({ cp: 0 }) });
  assert.equal(zero.cp, 0);
  const unscored = model.CardViewModel(fixtureCard(), { ...deps, scoreOf: () => null });
  assert.equal(unscored.cp, null);
});

test('no card gives no view model', () =>
{
  assert.equal(model.CardViewModel(undefined, deps), null);
});

test('the basics rows follow the shown list, with Studio values and words', () =>
{
  const rows = model.BasicsRows(fixtureCard(), sectionTools.parts.E2.shown, deps);
  assert.deepEqual(rows.map(row => row.id), sectionTools.parts.E2.shown.filter(id => id !== POWER_FIELD));
  const byId = Object.fromEntries(rows.map(row => [row.id, row]));
  assert.equal(byId.rarity.text, 'Rare');
  assert.equal(byId.class.value, 'reaver');
  assert.equal(byId.spCost.text, String(FIXTURE_COSTS.stamina));
  assert.equal(byId.mpCost.text, String(FIXTURE_COSTS.mana));
  assert.equal(byId.target.value, 'self');
  assert.equal(byId.school.value, 'martial');
  assert.equal(byId.class.label, 'Class');
});

test(POWER_FIELD, () =>
{
  const plain = model.BasicsRows(fixtureCard(), [POWER_FIELD], deps);
  assert.deepEqual(plain, []);
  const power = fixtureCard({ tags: [POWER_RULES.tag] });
  const [row] = model.BasicsRows(power, [POWER_FIELD], deps);
  assert.equal(row.value, POWER_RULES.defaultDuration);
  assert.deepEqual(
    row.choices.map(choice => [choice.value, choice.label]),
    Object.values(POWER_RULES.durations).map(id => [id, POWER_RULES.durationLabels[id]]),
  );
  assert.ok(model.FreeFieldIds([], power).includes(POWER_FIELD));
  assert.ok(!model.FreeFieldIds([], fixtureCard()).includes(POWER_FIELD));
});

test('a list field offers the Studio options; a number field offers 0 to max', () =>
{
  const rarityChoices = model.FieldChoices('rarity', fixtureCard(), deps);
  assert.deepEqual(rarityChoices.map(choice => choice.value), ['common', 'rare']);
  const costChoices = model.FieldChoices('spCost', fixtureCard(), deps);
  assert.equal(costChoices.length, 11);
  assert.equal(costChoices[0].value, 0);
  const schools = model.FieldChoices('school', fixtureCard(), deps);
  assert.deepEqual(schools.map(choice => choice.value), inspector.basics.schools);
});

test('the Type choices are the configured Card Types', () =>
{
  const types = model.FieldChoices('type', fixtureCard(), deps);
  assert.ok(types.length > 1);
  assert.ok(types.every(choice => choice.value && choice.label));
});

test('the fields not shown yet are what + Add offers', () =>
{
  const free = model.FreeFieldIds(sectionTools.parts.E2.shown);
  assert.deepEqual(free, ['hpCost', 'costRule']);
  assert.deepEqual(model.FreeFieldIds(inspector.basics.fields.map(field => field.id)), []);
});

test('a field the card holds is its own; one it lacks reads as the default', () =>
{
  const own = model.BasicsRows(fixtureCard(), ['class'], deps);
  const lacking = fixtureCard();
  delete lacking.class;
  const inherited = model.BasicsRows(lacking, ['class'], deps);
  assert.equal(own[0].source, inspector.basics.ownSource);
  assert.equal(inherited[0].source, inspector.basics.defaultSource);
});

test('an own field that differs from the game card is a local edit; each source has a slug', () =>
{
  const edited = model.BasicsRows(
    fixtureCard(),
    ['class', 'rarity'],
    { ...deps, differsOf: (card, fieldId) => fieldId === 'rarity' },
  );
  assert.equal(edited[0].source, inspector.basics.ownSource);
  assert.equal(edited[1].source, inspector.basics.editedSource);
  const { sourceSlugs } = inspector.basics;
  const slugs = [inspector.basics.ownSource, inspector.basics.editedSource, inspector.basics.defaultSource]
    .map(source => sourceSlugs[source]);
  assert.equal(new Set(slugs).size, slugs.length);
  assert.ok(slugs.every(Boolean));
});

test('an HP cost effect shows as the HP cost', () =>
{
  const card = fixtureCard({ effects: [{ op: 'loseHp', target: 'self', amount: 3 }] });
  const [row] = model.BasicsRows(card, ['hpCost'], deps);
  assert.equal(row.value, 3);
});

test('every view the header offers names a Studio feature or is Properties', () =>
{
  const viewIds = new Set(featureTable.features
    .map(feature => feature.viewId ?? feature.id));
  const mounted = inspector.views.list.filter(view => view.id !== inspector.views.default);
  assert.ok(mounted.length >= 5);
  for (const view of mounted)
  {
    assert.ok(viewIds.has(view.id), view.id);
    assert.ok(Boolean(view.openPane) || (view.mount && view.start), `${view.id} opens a pane or mounts and starts`);
  }
});

test('the inspector words exist for every view and field', () =>
{
  const text = readJson('studioText/workspaceInspector.json');
  for (const view of inspector.views.list)
  {
    assert.ok(text.views[view.id], view.id);
    assert.ok(text.views.tips[view.id], view.id);
  }
  for (const field of inspector.basics.fields)
  {
    assert.ok(text.fields[field.id].label, field.id);
    assert.ok(text.fields[field.id].tip, field.id);
  }
});

test('a view that shares its element with a pane names a pane the workspace has', () =>
{
  const hosted = readJson('studio/workspace/config/hosted.json');
  const known = new Set([
    hosted.play.pane,
    ...hosted.toolPanes.list.map(tool => tool.id),
  ]);
  const text = readJson('studioText/workspaceInspector.json');
  const shared = inspector.views.list.filter(view => view.pane);
  assert.ok(shared.length >= 4);
  for (const view of shared)
  {
    assert.ok(known.has(view.pane), view.pane);
  }
  assert.ok(text.views.openedIn.includes('{pane}') && text.views.openIn.includes('{pane}'));
});

test('the code button sits on card and Studio sections only and has its words', () =>
{
  const text = readJson('studioText/workspaceInspector.json');
  const cardSections = [
    ...Object.values(inspector.ids),
    ...inspector.studioSections.order,
  ];
  assert.ok(inspector.sectionMenu.withCode.length > 0);
  for (const id of inspector.sectionMenu.withCode)
  {
    assert.ok(cardSections.includes(id), id);
  }
  assert.ok(text.section.codeTip.includes('{name}'));
  assert.ok(inspector.glyphs.code && inspector.classes.sectionCode.includes('sec-code'));
});

const WEIGHTS = {
  'categories:skill': { val: 2 },
  'rarity:rare': { val: -3 },
  'costs:sp': { val: 0 },
  'effects:loseHp': { val: 1.5, mult: { value: true } },
};
const weightDeps = { ...deps, weightEntryOf: key => WEIGHTS[key] };

test('Card basics rows carry the weight chip of the Weights row they edit', () =>
{
  const shown = ['type', 'rarity', 'spCost', 'hpCost', 'class'];
  const rows = model.BasicsRows(fixtureCard(), shown, weightDeps);
  const chips = Object.fromEntries(rows.map(row => [row.id, row.weight]));
  assert.deepEqual(chips.type, { key: 'categories:skill', text: '+2' });
  assert.deepEqual(chips.rarity, { key: 'rarity:rare', text: '-3' });
  assert.deepEqual(chips.spCost, { key: 'costs:sp', text: '±0' });
  assert.deepEqual(chips.hpCost, { key: 'effects:loseHp', text: '×1.5' });
  assert.equal(chips.class, null, 'a field with no weight shows no chip');
});

test('a weight the scoring does not hold shows no chip', () =>
{
  const none = { ...deps, weightEntryOf: () => undefined };
  const [row] = model.BasicsRows(fixtureCard(), ['rarity'], none);
  assert.equal(row.weight, null);
});

test('Target and HP cost show a change dot when only their derived value changed', async () =>
{
  const changes = await import(
    '../tools/score-studio/studio/workspace/inspector/basicsChanges.js'
  );
  const memory = await import('../tools/score-studio/studio/workspace/inspector/sectionMemory.js');
  memory.SetSectionDerivedReader('target', def => def.effects[0].target);
  memory.SetSectionDerivedReader('hpCost', def => def.effects[0].amount);
  try
  {
    memory.ForgetSectionMemory();
    const card = {
      ...fixtureCard(),
      id: 'dot-card',
      effects: [{ op: 'damage', target: 'enemy', amount: 1 }],
    };
    const shown = ['target', 'hpCost', 'rarity'];
    memory.TrackSection('E2', card);
    assert.deepEqual([...changes.ChangedFieldIds(card, shown)], []);
    card.effects[0].target = 'self';
    card.effects[0].amount = 4;
    memory.TrackSection('E2', card);
    assert.deepEqual([...changes.ChangedFieldIds(card, shown)].sort(), ['hpCost', 'target']);
  }
  finally
  {
    memory.SetSectionDerivedReader('target', null);
    memory.SetSectionDerivedReader('hpCost', null);
  }
});

test(signedCase.rarity, async t =>
{
  const { state } = await import('../tools/score-studio/studio/studioState.js');
  const { BuildWeightGroups, WeightEntryIn, WeightGroup } = await import('../tools/score-studio/studio/weightRows.js');
  const { CombatPower } = await import('../src/model/combatPower.js');
  const { rarity } = fixtureCard();
  const saved = state.scoring;
  t.after(() => { state.scoring = saved; });
  state.scoring = structuredClone(saved);
  const entry = () => WeightEntryIn(BuildWeightGroups(), WeightGroup.rarity, rarity);
  const cost = WeightEntryIn(BuildWeightGroups(), WeightGroup.costs, signedCase.sp);
  assert.equal(cost.val, saved.costs.sp.weight);
  assert.equal(entry().base, -state.repoScoring.rarity.discount[rarity]);
  for (const delta of [cost.val, -cost.val, 0, entry().base])
  {
    entry().set(delta);
    assert.equal(entry().val, delta);
    assert.equal(CombatPower(0, rarity, state.scoring), delta);
    assert.equal(model.WeightChipText(entry()), model.WeightChipText({ val: delta }));
  }
});
