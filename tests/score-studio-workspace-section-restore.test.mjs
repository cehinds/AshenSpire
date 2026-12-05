// Restoring a section (Undo, Back to applied) puts its keys back and, for the sections that
// change card mechanics, clears the card text of mechanics that are gone.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const { RestoreKeysEdit } = await import(
  '../tools/score-studio/studio/workspace/inspector/sectionSliceEdit.js'
);
const AutoText = await import('../tools/score-studio/studio/upgradeAutoText.js');

const EFFECTS = 'E3';
const TEXT = 'E5';
const DAMAGE = { op: 'damage' };

function cardWithBlockText()
{
  return {
    effects: [DAMAGE, { op: 'block' }],
    textTemplate: '{damage} damage. Gain {block} Block.',
  };
}

test('restoring the effects clears card text of the effect that went, and keeps the rest', () =>
{
  const card = cardWithBlockText();
  const seen = [];
  RestoreKeysEdit(EFFECTS, { effects: [DAMAGE] }, def => seen.push(structuredClone(def)))(card);
  assert.deepEqual(card.effects, [DAMAGE]);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].effects, [DAMAGE]);
});

test('the dropper runs once the keys are back, so it sees the restored effects', () =>
{
  const card = cardWithBlockText();
  const dropStale = def =>
  {
    def.textTemplate = def.textTemplate.replace(' Gain {block} Block.', '');
  };
  RestoreKeysEdit(EFFECTS, { effects: [DAMAGE] }, dropStale)(card);
  assert.equal(card.textTemplate, '{damage} damage.');
});

test('Card text restores its own text and does not clear any', () =>
{
  const card = cardWithBlockText();
  let called = false;
  RestoreKeysEdit(TEXT, { textTemplate: 'Own words.' }, () =>
  {
    called = true;
  })(card);
  assert.equal(card.textTemplate, 'Own words.');
  assert.equal(called, false);
});

const { SectionData, MergedImport } = await import(
  '../tools/score-studio/studio/workspace/inspector/sectionTransfer.js'
);

test('an export holds the section keys only', () =>
{
  const card = {
    id: 'export-card',
    name: 'Export card',
    effects: [DAMAGE],
    textTemplate: 'Words.',
  };
  assert.deepEqual(SectionData(EFFECTS, card), { effects: [DAMAGE] });
});

test('an import lays the pasted section keys over the current ones', () =>
{
  const card = {
    id: 'import-card',
    effects: [DAMAGE],
  };
  const pasted = {
    effects: [{ op: 'block' }],
    name: 'Ignored',
  };
  const merged = MergedImport(EFFECTS, card, pasted);
  assert.deepEqual(JSON.parse(merged.slice), { effects: [{ op: 'block' }] });
  assert.equal(MergedImport(EFFECTS, card, { name: 'Only this' }).empty, true);
});

test('an import whose value is the wrong kind changes nothing and names the key', () =>
{
  const card = {
    id: 'import-kind-card',
    name: 'Import kind card',
    effects: [DAMAGE],
  };
  const result = MergedImport(EFFECTS, card, { effects: 'not a list' });
  assert.deepEqual(result.mismatched, ['effects']);
  assert.equal(result.slice, undefined);
  assert.deepEqual(MergedImport(EFFECTS, card, { effects: null }).mismatched, ['effects']);
});

test('restoring Upgrades drops the stored Auto choice so the custom text stays custom', () =>
{
  const UPGRADES = 'upgrades';
  const custom = {
    textTemplate: 'Custom upgrade words.',
    effects: [],
  };
  const card = {
    id: 'upgrade-restore-card',
    effects: [DAMAGE],
    upgrade: structuredClone(custom),
  };
  AutoText.SetUpgradeAutoText(card, true);
  assert.equal(AutoText.IsUpgradeAutoText(card), true);
  RestoreKeysEdit(UPGRADES, { upgrade: custom }, () => undefined)(card);
  assert.equal(AutoText.IsUpgradeAutoText(card), false);
});

test('an override import may fill a card with none, and a null import may clear one', () =>
{
  const OVERRIDE = 'override';
  const bare = {
    id: 'override-import-card',
    effects: [DAMAGE],
  };
  const filled = MergedImport(OVERRIDE, bare, { override: { cp: 10 } });
  assert.equal(filled.mismatched, undefined);
  assert.equal(typeof filled.slice, 'string');
  const cleared = MergedImport(OVERRIDE, bare, { override: null });
  assert.equal(cleared.mismatched, undefined);
});
