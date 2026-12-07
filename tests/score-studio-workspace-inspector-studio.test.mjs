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
    rawOf: () => -3,
    rarityDiscountOf: () => 0,
    partWordsOf: (scored, key) => ({ label: key, title: '' }),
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
  assert.equal(rows.at(-1).text, 'Loot pool (default)');
  assert.equal(rows.at(-1).choices, undefined);
});

const extras = await import('../tools/score-studio/studio/workspace/inspector/upgradeExtras.js');

function extraDeps(changes = {})
{
  return {
    upgradedTextOf: () => 'Printed upgraded.',
    isAutoText: () => true,
    previewOn: () => false,
    ...changes,
  };
}

test('the upgrade text row shows the printed words in Auto and the template in Custom', () =>
{
  const withUpgrade = { id: 'x', textTemplate: 'Base.', upgrade: { textTemplate: 'Own {damage}.' } };
  const auto = extras.UpgradeExtraRows(withUpgrade, extraDeps());
  assert.deepEqual(auto.map(row => row.id), ['upgrade:text', 'upgrade:auto', 'upgrade:preview']);
  assert.equal(auto[0].text, 'Printed upgraded.');
  assert.equal(auto[0].activate, true);
  assert.equal(auto[1].text, words.studio.upgrade.auto);
  const custom = extras.UpgradeExtraRows(withUpgrade, extraDeps({ isAutoText: () => false }));
  assert.equal(custom[0].text, 'Own {damage}.');
  assert.equal(custom[1].text, words.studio.upgrade.custom);
  assert.equal(custom[1].action, 'upgradeAuto');
});

test('the upgrade preview row is a view switch with no toast', () =>
{
  const off = extras.UpgradeExtraRows(card, extraDeps())[2];
  assert.equal(off.text, words.studio.upgrade.off);
  assert.equal(off.quiet, true);
  assert.equal(off.action, 'upgradePreview');
  assert.equal(extras.UpgradeExtraRows(card, extraDeps({ previewOn: () => true }))[2].value, true);
});

test('+ Add offers the addable effects then every status, by prefix', () =>
{
  const choices = extras.UpgradeAddChoices(['weak', 'frail']);
  const prefixes = inspector.studioSections.upgradeExtras;
  assert.ok(choices.some(choice => choice.value === `${prefixes.effectPrefix}damage`));
  assert.deepEqual(
    choices.filter(choice => choice.value.startsWith(prefixes.statusPrefix)).map(choice => choice.value),
    ['status:frail', 'status:weak'],
  );
});

test('an upgraded effect row can be removed by its index', () =>
{
  const [value] = model.UpgradeRows(card, deps());
  assert.equal(value.removeIndex, 0);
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

test('art layer rows carry transform values and background tint presets with swatches', () =>
{
    const artFixture = JSON.parse(
        readFileSync(
            fileURLToPath(
                new URL('./fixtures/score-studio-inspector-art.json', import.meta.url),
            ),
            'utf8',
        ),
    );
    const { backgroundLayer, tintPresets } = artFixture;
    const [row] = model.ArtRows(
        card,
        deps({
            layersOf: () => [backgroundLayer],
            tintPresetsOf: () => tintPresets,
        }),
    );
    const [preset] = tintPresets;
    assert.equal(row.transform.opacity, backgroundLayer.transform.opacity);
    assert.equal(row.transform.rotation, backgroundLayer.transform.rotation);
    assert.equal(row.transform.scale, backgroundLayer.transform.scale);
    assert.equal(row.hasTransform, backgroundLayer.hasTransform);
    assert.equal(row.backgroundTint.value, backgroundLayer.backgroundColor.value);
    assert.equal(row.backgroundTint.label, words.studio.art.tintNone);
    assert.ok(row.backgroundTint.choices.some((choice) => choice.swatch === preset.color));
    assert.ok(
        row.backgroundTint.choices.some(
            (choice) => choice.swatch === backgroundLayer.backgroundColor.value,
        ),
    );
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
  assert.equal(rows[0].changed, 'override.switchChanged');
  assert.equal(rows[1].changed, 'override.changed');
});

test('score parts: CP, rank, then each non-zero part, the biggest first', () =>
{
  const rows = model.PartRows(card, deps());
  assert.deepEqual(rows.map(row => row.id), ['cp', 'rank', 'part:SP', 'part:damage']);
  assert.equal(rows[0].text, '15');
  assert.equal(rows[2].text, '-5');
  assert.equal(rows[2].tip, 'about SP');
});

test('score parts: rarity and rounding rows make the parts add up to the CP', () =>
{
  const rows = model.PartRows(card, deps({
    scoreOf: () => ({ cp: 1, rank: 0, raw: 11, rarity: 'uncommon' }),
    partsOf: () => ({ damage: 12.5, SP: -2 }),
    rawOf: () => 11,
    rarityDiscountOf: () => 10,
  }));
  const [cp, , ...parts] = rows;
  assert.deepEqual(parts.map(row => row.id), ['part:damage', 'rarity', 'part:SP', 'rounding']);
  assert.equal(parts.reduce((total, row) => total + row.value, 0), Number(cp.text));
  assert.match(rows.find(row => row.id === 'rarity').label, /Uncommon/);
});

test('score parts: an override marks the CP and keeps the scored CP the parts add up to', () =>
{
  const rows = model.PartRows(card, deps({
    scoreOf: () => ({ cp: 42, rank: 1, raw: 11, rarity: 'uncommon', overridden: true }),
    partsOf: () => ({ damage: 11 }),
    rawOf: () => 11,
    rarityDiscountOf: () => 10,
  }));
  assert.deepEqual(rows.map(row => row.id), ['cp', 'scored', 'rank', 'part:damage', 'rarity']);
  assert.match(rows[0].text, /^42 \(/);
  assert.equal(rows[1].text, '1');
});

test('score parts: part keys read as words and every part has a tip', () =>
{
  const keys = ['pullRetreat', 'category:sweep', 'maneuver:smash', 'ramp.honed', 'effect count'];
  const rows = model.PartRows(card, deps({
    partsOf: () => Object.fromEntries(keys.map(key => [key, 3])),
    partTipOf: () => '',
    rawOf: () => 15,
  })).filter(row => row.id.startsWith('part:'));
  assert.deepEqual(
    rows.map(row => row.label),
    ['Pull retreat', 'Category: Sweep', 'Maneuver: Smash', 'Ramp: Honed', 'Effect count'],
  );
  // pullRetreat has no tip of its own here: the feature text describes it, and the test hides it.
  const tipless = rows.filter(row => !row.tip).map(row => row.id);
  assert.deepEqual(tipless, ['part:pullRetreat']);
});

test('every Studio-only section has a label word and its words', () =>
{
  for (const id of inspector.studioSections.order)
  {
    assert.ok(words.studio.sections[id], id);
  }
});

test('trigger cards expose trigger effect and limit upgrade rows and sync upgraded view', async () =>
{
  const edit = await import('../tools/score-studio/studio/upgradeEdit.js');
  const { upgradedDefinition } = await import('../src/model/cardUpgrade.js');
  const triggeredCard = {
    id: 'fixture.triggerUpgrade',
    name: 'Trigger Card',
    effects: [],
    triggers: [
      {
        on: 'turnEnd',
        once: true,
        do: [
          { op: 'block', target: 'self', amount: 3 },
          { op: 'changeAttribute', target: 'self', attribute: 'strength', amount: 1, thisTurn: true },
        ],
      },
    ],
  };

  const rows = model.UpgradeRows(triggeredCard, deps());
  assert.ok(rows.some(r => r.id === 'trigger:0:do:0' && r.action === 'upgradeTriggerValue' && r.value === 3));
  const attrRow = rows.find(r => r.id === 'trigger:0:do:1');
  assert.ok(attrRow && attrRow.text === '+1' && attrRow.range.min < 0);
  const limitRow = rows.find(r => r.id === 'trigger:0:limitPerCombat');
  assert.ok(limitRow && limitRow.action === 'upgradeTriggerLimit' && limitRow.value === 1);

  edit.SetUpgradeTriggerNumber(triggeredCard, 0, 0, 'amount', 6);
  edit.SetUpgradeTriggerLimit(triggeredCard, 0, 'limitPerCombat', 3);
  assert.equal(triggeredCard.triggers[0].do[0].amount, 3, 'base trigger unchanged');
  assert.equal(triggeredCard.upgrade.triggers[0].do[0].amount, 6);
  assert.equal(triggeredCard.upgrade.triggers[0].limitPerCombat, 3);
  assert.equal(triggeredCard.upgrade.triggers[0].once, undefined);

  const view = edit.UpgradedView(triggeredCard);
  const gameDef = upgradedDefinition(triggeredCard);
  assert.equal(view.triggers[0].do[0].amount, 6);
  assert.equal(gameDef.triggers[0].limitPerCombat, 3);

  edit.SetUpgradeTriggerLimit(triggeredCard, 0, 'limitPerCombat', null);
  assert.equal(triggeredCard.upgrade.triggers[0].limitPerCombat, undefined);
  const afterUnlimited = model.UpgradeRows(triggeredCard, deps()).find(r => r.id === 'trigger:0:limitPerCombat');
  assert.ok(afterUnlimited && afterUnlimited.value === null && afterUnlimited.text === words.studio.upgrade.unlimited);
});

test('UpgradeDivergesFromBase & SyncUpgradeFromBase rebase stale upgrade effects and triggers while keeping numeric bumps', async () =>
{
  const edit = await import('../tools/score-studio/studio/upgradeEdit.js');
  const stale = {
    id: 'fixture.sync',
    effects: [
      { op: 'applyStatus', status: 'frail', stacks: 2, target: 'enemy' },
      { op: 'block', amount: 5, target: 'self' },
    ],
    triggers: [
      { on: 'playerTurnEnd', limitPerCombat: 1, do: [{ op: 'block', target: 'self', amount: 4 }] },
      { on: 'cardPlayed', do: [{ op: 'draw', amount: 1 }] },
    ],
    upgrade: {
      effects: [
        { op: 'applyStatus', status: 'frail', stacks: 4, target: 'enemy' },
        { op: 'applyStatus', status: 'vulnerable', stacks: 2, target: 'enemy' },
      ],
      triggers: [
        { on: 'playerTurnEnd', limitPerCombat: 3, do: [{ op: 'block', target: 'self', amount: 7 }] },
      ],
    },
  };
  assert.equal(edit.UpgradeDivergesFromBase(stale), true);
  edit.SyncUpgradeFromBase(stale);
  assert.equal(edit.UpgradeDivergesFromBase(stale), false);
  assert.equal(stale.upgrade.effects[0].stacks, 4, 'preserved matching Frail upgrade bump');
  assert.equal(stale.upgrade.effects[1].op, 'block', 'replaced stale Vulnerable with base Block');
  assert.equal(stale.upgrade.triggers.length, 2, 'added missing base trigger 2');
  assert.equal(stale.upgrade.triggers[0].limitPerCombat, 3, 'preserved trigger 1 limit bump');
  assert.equal(stale.upgrade.triggers[0].do[0].amount, 7, 'preserved trigger 1 block bump');
});
