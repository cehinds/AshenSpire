// The Studio-only sections' adapter (docs/design/studio-mockup-port.md, task 3.6c): the rows of
// Upgrades, Appearances, Art layers, Override and Score parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STUDIO_URL = '../tools/score-studio/';
const readJson = path => JSON.parse(readFileSync(
  fileURLToPath(new URL(STUDIO_URL + path, import.meta.url)),
  'utf8',
));
const inspector = readJson('studio/workspace/config/inspector.json');
const words = readJson('studioText/workspaceInspector.json');

const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const model = await import('../tools/score-studio/studio/workspace/inspector/studioViewModel.js');

function deps(changes = {})
{
  return {
    upgradeCostOf: (def, pool) => (pool === 'sp' ? 2 : null),
    baseCostOf: () => 1,
    appearancesOf: () => ({
      decks: [{ id: 'a', name: 'Alpha', copies: 2 }, { id: 'b', name: 'Beta', copies: 1 }],
      starterDecks: [{ key: 'shared', isShared: true, copies: 1 }, { key: 'reaver', copies: 0 }],
      cardPools: [{ poolId: 'loot', scopeKey: 'default' }],
    }),
    layersOf: () => [
      { id: 'a', label: 'Glow', shown: true, canHide: true },
      { id: 'bg', label: 'Background', shown: false, canHide: false },
    ],
    overrideOf: () => null,
    maxRank: () => 3,
    scoreOf: () => ({ cp: 14.6, rank: 2 }),
    partsOf: () => ({ damage: 2, SP: -5, nothing: 0 }),
    partTipOf: key => `about ${key}`,
    formatScore: value => (value > 0 ? `+${value}` : String(value)),
    rankNameOf: rank => `Rank ${rank}`,
    ...changes,
  };
}

const card = {
  id: 'fixture.studio',
  upgrade: { effects: [{ op: 'applyStatus', status: 'frail', stacks: 3, target: 'enemy' }] },
};

test('the upgrade lists each changed number and target, then the two costs', () =>
{
  const rows = model.UpgradeRows(card, deps());
  assert.deepEqual(rows.map(row => row.id), ['effect:0', 'target:0', 'cost:sp', 'cost:mp']);
  assert.equal(rows[0].value, 3);
  assert.deepEqual(rows[0].args, [0, 'stacks']);
  assert.equal(rows[2].text, '2');
  assert.equal(rows[3].text, words.studio.upgrade.same);
  assert.equal(rows[3].value, null);
});

test('an enemy-targeted upgrade effect gets a target row that edits that effect', () =>
{
  const target = model.UpgradeRows(card, deps()).find(row => row.id === 'target:0');
  assert.equal(target.value, 'enemy');
  assert.equal(target.action, 'upgradeTarget');
  assert.deepEqual(target.args, [0]);
  assert.ok(target.choices.some(choice => choice.value === 'self'));
  assert.ok(/target/i.test(target.label));
});

test('a card with no upgrade still offers the costs', () =>
{
  assert.equal(model.UpgradeRows({ id: 'x' }, deps()).length, 2);
});

test('appearances: custom decks, a copies row per starter deck, pools', () =>
{
  const rows = model.AppearanceRows(card, deps());
  assert.equal(rows[0].text, 'Alpha ×2, Beta');
  assert.equal(rows[1].action, 'starterCopies');
  assert.equal(rows[1].undoable, false);
  assert.equal(rows[1].value, 1);
  assert.equal(rows.at(-1).text, 'loot default');
  assert.equal(rows.at(-1).choices, undefined);
});

test('a starter copies row asks before it writes the starter deck file', () =>
{
  const row = model.AppearanceRows(card, deps())[1];
  assert.ok(row.confirm.tokens.deck.length > 0);
  assert.match(row.confirm.tokens.file, /starterDeck\.json$/);
  for (const key of [row.confirm.title, row.confirm.text, row.confirm.confirm, row.changedOne])
  {
    assert.ok(key.split('.').reduce((node, part) => node?.[part], words.studio), key);
  }
  assert.equal(row.choices.length, inspector.studioSections.copiesMax + 1);
});

test('typed upgrade numbers carry the range they are kept to', () =>
{
  const [value] = model.UpgradeRows(card, deps());
  assert.deepEqual(value.range, { min: 0, max: inspector.studioSections.countMax });
  const cost = model.UpgradeRows(card, deps()).find(row => row.id === 'cost:sp');
  assert.deepEqual(cost.range, { min: 0, max: inspector.studioSections.costMax });
});

test('art layers read Shown or Hidden, and a locked layer says so', () =>
{
  const [glow, background] = model.ArtRows(card, deps());
  assert.equal(glow.text, words.studio.art.shown);
  assert.equal(background.text, words.studio.art.hidden);
  assert.equal(background.locked, true);
  assert.deepEqual(glow.args, ['a']);
});

test('an art layer row carries its asset, choices and grip, and Reset follows the card', () =>
{
  const layer = {
    id: 'object',
    label: 'Object',
    shown: true,
    canHide: true,
    fixed: false,
    assetId: 'L.object.1',
    assetName: 'L.object.1 Scythe',
    ownAsset: null,
    assetChoices: [{ value: null, label: 'Default' }, { value: 'L.object.4', label: 'L.object.4' }],
    thumbUrl: '/art/object.png',
  };
  const [row] = model.ArtRows(card, deps({ layersOf: () => [layer] }));
  assert.equal(row.layerId, 'object');
  assert.equal(row.asset.value, null);
  assert.equal(row.asset.choices.length, 2);
  assert.equal(row.asset.thumbUrl, '/art/object.png');
  assert.equal(row.fixed, false);
  assert.equal(model.ArtResetRow(card, deps({ layersCustomised: () => false })).disabled, true);
  assert.equal(model.ArtResetRow(card, deps({ layersCustomised: () => true })).disabled, false);
});

test('the override shows rank and CP only while it is on', () =>
{
  assert.deepEqual(model.OverrideRows(card, deps()).map(row => row.id), ['enabled']);
  const on = deps({ overrideOf: () => ({ rank: 2 }) });
  const rows = model.OverrideRows(card, on);
  assert.deepEqual(rows.map(row => row.id), ['enabled', 'rank', 'cp']);
  assert.equal(rows[1].text, 'Rank 2');
  assert.equal(rows[2].text, words.studio.override.auto);
  assert.equal(rows[1].choices.length, 5);
});

test('score parts: CP, rank, then each non-zero part, the biggest first', () =>
{
  const rows = model.PartRows(card, deps());
  assert.deepEqual(rows.map(row => row.id), ['cp', 'rank', 'part:SP', 'part:damage']);
  assert.equal(rows[0].text, '15');
  assert.equal(rows[2].text, '-5');
  assert.equal(rows[2].tip, 'about SP');
});

test('every Studio-only section has a label word and its words', () =>
{
  for (const id of inspector.studioSections.order)
  {
    assert.ok(words.studio.sections[id], id);
  }
});
