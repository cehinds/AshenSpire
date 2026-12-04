// The equipment inspector's adapter (docs/design/studio-mockup-port.md, task 4.1): a fixture item
// becomes the header, the item basics, the traits, the override and the score breakdown rows.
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
const model = await import('../tools/score-studio/studio/workspace/inspector/itemViewModel.js');
const titles = await import('../tools/score-studio/studio/workspace/inspector/itemTitles.js');

const sword = {
  key: 'weapon:sword',
  kind: 'weapon',
  name: 'Iron Sword',
  rarity: 'rare',
  gearType: 'sword',
  poiseDamage: 3,
  range: 'reach',
  mods: ['self.thorns=+2', 'smash.hitBurn=-1'],
};
const plate = { key: 'armour:plate', kind: 'armour', name: 'Plate', gearGroup: 'heavy', poise: 6 };
const charm = { key: 'relic:charm', kind: 'relic', name: 'Charm', props: ['lucky'] };

function deps(changes = {})
{
  return {
    scoreOf: () => ({
      cp: 14.6,
      rank: 2,
      parts: { damage: 2.04, SP: -5, nothing: 0 },
      convention: { name: 'Iron Sword of Thorns', dropped: ['of Fire'] },
    }),
    weaponTypes: () => ({ sword: { label: 'Sword', poiseDamage: 3 }, axe: { poiseDamage: 4 } }),
    armourGroups: () => ({ heavy: { label: 'Heavy' }, light: { label: 'Light' } }),
    describeMod: raw =>
    {
      const [key, value] = raw.split('=');
      return { raw, key, value: Number(value), label: key.toUpperCase(), pts: Number(value) * 1.5 };
    },
    typeModsOf: () => ['weapon.poise=+1'],
    gearFields: () => ({ thorns: { label: 'Thorns', weight: 2 } }),
    quickTraits: () => [{ label: 'Burn', mod: 'smash.hitBurn=+1' }],
    overrideOf: () => null,
    maxRank: () => 3,
    rankNameOf: rank => `Rank ${rank}`,
    formatScore: value => (value > 0 ? `+${value}` : String(value)),
    ...changes,
  };
}

test('a weapon shows rarity, type, poise damage and range, each with the edit that sets it', () =>
{
  const rows = model.ItemBasicsRows(sword, deps());
  assert.deepEqual(rows.map(row => row.id), ['rarity', 'type', 'poiseDamage', 'range']);
  assert.deepEqual(rows.map(row => row.value), ['rare', 'sword', 3, 'reach']);
  assert.deepEqual(rows.map(row => row.args), [['rarity'], ['type'], ['poiseDamage'], ['range']]);
  assert.ok(rows.every(row => row.action === 'field'));
  assert.equal(rows[1].text, 'Sword');
  assert.equal(rows[1].label, words.item.fields.weaponType);
  assert.equal(rows[2].allowNumber, true);
});

test('armour offers its group and poise; a relic only its rarity', () =>
{
  assert.deepEqual(
    model.ItemBasicsRows(plate, deps()).map(row => row.id),
    ['rarity', 'type', 'poise'],
  );
  assert.equal(model.ItemBasicsRows(plate, deps())[1].label, words.item.fields.armourGroup);
  assert.deepEqual(model.ItemBasicsRows(charm, deps()).map(row => row.id), ['rarity']);
});

test('a number outside the picks is kept as a pick so the row can show it', () =>
{
  const row = model.ItemBasicsRows({ ...sword, poiseDamage: 12 }, deps())[2];
  assert.equal(row.choices.at(-1).value, 12);
  assert.equal(row.choices.length, inspector.item.numberMax.poiseDamage + 2);
});

test('the header carries the name, kind, type and the CP with its rank', () =>
{
  const header = model.ItemHeader(sword, deps());
  assert.equal(header.name, 'Iron Sword');
  assert.equal(header.kindText, words.item.kinds.weapon);
  assert.equal(header.typeRow.text, 'Sword');
  assert.equal(header.cp, 15);
  assert.equal(header.rankName, 'Rank 2');
  assert.equal(model.ItemHeader(charm, deps()).typeRow, null);
});

test('traits: the type gives base chips, the item its own editable rows', () =>
{
  assert.equal(model.ItemBaseTraits(sword, deps()).length, 1);
  assert.deepEqual(
    model.ItemBaseTraits(charm, deps()).map(chip => chip.text),
    ['Property: Lucky'],
  );
  const rows = model.ItemTraitRows(sword, deps());
  assert.deepEqual(rows.map(row => [row.index, row.name, row.value]), [
    [0, 'SELF.THORNS', 2],
    [1, 'SMASH.HITBURN', -1],
  ]);
  assert.equal(rows[0].action, 'traitAmount');
  assert.deepEqual(rows[1].args, [1]);
  assert.deepEqual(model.ItemTraitRows(charm, deps()), []);
});

test('the four item sections take the item names; other panes keep theirs', () =>
{
  assert.equal(titles.ItemSectionTitle('E2'), words.item.sections.basics);
  assert.equal(titles.ItemSectionTitle('E3'), words.item.sections.traits);
  assert.equal(titles.ItemSectionTitle('E4'), words.item.sections.override);
  assert.equal(titles.ItemSectionTitle('E5'), words.item.sections.parts);
  assert.equal(titles.ItemSectionTitle('E6'), null);
  assert.equal(titles.InspectedItemSectionTitle('E3'), null);
});

test('a base chip shows the label and amount, never the raw code', () =>
{
  const [chip] = model.ItemBaseTraits(sword, deps());
  assert.equal(chip.text, 'Base: WEAPON.POISE +1');
  assert.ok(!chip.text.includes('='));
});

test('a relic property id reads as words', () =>
{
  const relic = { ...charm, props: ['ashenGrip'] };
  assert.deepEqual(
    model.ItemBaseTraits(relic, deps()).map(chip => chip.text),
    ['Property: Ashen grip'],
  );
});

test('the row an added mod landed on is found by its trait, not its amount', () =>
{
  assert.equal(model.ItemTraitRowFor(sword, 'self.thorns=+3', deps()).index, 0);
  assert.equal(model.ItemTraitRowFor(sword, 'self.guard=+1', deps()), undefined);
});

test('+ Add lists the quick traits, then each scored field at the default amount', () =>
{
  const choices = model.ItemTraitChoices(deps());
  assert.equal(choices[0].value, 'smash.hitBurn=+1');
  assert.equal(choices[1].value, 'self.thorns=+1');
});

test('the override is one switch until it is on, then rank and CP', () =>
{
  assert.deepEqual(model.ItemOverrideRows(sword, deps()).map(row => row.id), ['enabled']);
  const rows = model.ItemOverrideRows(sword, deps({ overrideOf: () => ({ rank: 1, cp: 20 }) }));
  assert.deepEqual(rows.map(row => row.id), ['enabled', 'rank', 'cp']);
  assert.equal(rows[0].text, words.item.override.on);
  assert.equal(rows[1].text, 'Rank 1');
  assert.equal(rows[2].text, '20');
  assert.deepEqual(rows[2].args, ['cp']);
});

test('the breakdown lists CP, rank, convention name, then the non-zero parts, biggest first', () =>
{
  const rows = model.ItemPartRows(sword, deps());
  assert.deepEqual(rows.map(row => row.id), ['cp', 'rank', 'convention', 'part:SP', 'part:damage']);
  assert.equal(rows[0].text, '15');
  assert.equal(rows[2].text, 'Iron Sword of Thorns');
  assert.equal(rows[3].text, '-5');
  assert.equal(rows[4].text, '+2');
});

test('every text key the item inspector asks for exists', () =>
{
  const { item } = words;
  const keys = [
    ...Object.keys(item.fields),
    ...Object.keys(item.override),
    ...Object.keys(item.parts),
  ];
  assert.ok(keys.length > 20);
  Object.values(inspector.item.sectionTitles).forEach(title =>
  {
    assert.ok(item.sections[title], title);
  });
  Object.values(inspector.item.typeFieldByKind).forEach(field =>
  {
    assert.ok(item.fields[field] && item.fields[`${field}Tip`], field);
  });
});
