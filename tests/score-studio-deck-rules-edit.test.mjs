// The deck rules edit model: what a deck overrides, resetting a field, and the checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import { CreateDeckRulesSection } from '../tools/score-studio/deckRulesSection.js';
import { IsEditableContentPath } from '../tools/owner/ownerPaths.mjs';
import {
  DefaultsFileText,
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

const sectionFixture = fixture.section;
const RESET_TIP_KEY = 'gallery.deckRules.resetTip';

function mountSection(dom)
{
  const changes = [];
  const section = CreateDeckRulesSection({
    document: dom.document,
    rarities: sectionFixture.rarities,
    classOptions: () => sectionFixture.classOptions,
    classLabel: classId => classId,
    baseline: () => baseline,
    resetTipKey: RESET_TIP_KEY,
    change: own => changes.push(own),
  });
  dom.document.body.append(section.element);
  section.paint(structuredClone(sectionFixture.deck), []);
  const byId = id => section.element.querySelector(`[id="${id}"]`);
  const problemLine = () => section.element.querySelector('.deck-rules-problem');
  return {
    section,
    changes,
    byId,
    problemLine,
    edit(id, value)
    {
      byId(id).value = value;
      byId(id).dispatchEvent(new dom.Event('change', { bubbles: true }));
    },
  };
}

test('the block shows the default as the placeholder and the deck\'s own number as the value', () => withKitDom(dom =>
{
  const { byId } = mountSection(dom);
  for (const [id, placeholder] of Object.entries(sectionFixture.placeholders))
  {
    assert.equal(byId(id).placeholder, placeholder, id);
  }
  for (const [id, value] of Object.entries(sectionFixture.values))
  {
    assert.equal(byId(id).value, value, id);
  }
}));

test('an edit reaches the host as the deck\'s own rules, or shows its problem and goes nowhere', () => withKitDom(dom =>
{
  for (const row of sectionFixture.edits)
  {
    const { changes, edit, problemLine, byId } = mountSection(dom);
    edit(row.id, row.value);
    if (row.expectedChange)
    {
      assert.deepEqual(changes, [row.expectedChange], row.name);
      assert.equal(problemLine().hidden, true, row.name);
      continue;
    }
    assert.deepEqual(changes, [], row.name);
    assert.equal(problemLine().hidden, false, row.name);
    assert.equal(problemLine().textContent, row.expectedProblem, row.name);
    assert.equal(byId(row.id).getAttribute('aria-invalid'), 'true', row.name);
  }
}));

test('the reset puts one field back on its default and shows only while it is overridden', () => withKitDom(dom =>
{
  const { byId, changes } = mountSection(dom);
  const resets = id => byId(id).parentNode.querySelector('[data-reset-field]');
  assert.equal(resets(sectionFixture.reset.id).hidden, false);
  assert.equal(resets('deck-rule-min-size').hidden, true);
  resets(sectionFixture.reset.id).click();
  assert.deepEqual(changes, [sectionFixture.reset.expectedChange]);
}));

test('focusing a field opens the block and moves the focus to it', () => withKitDom(dom =>
{
  const { section, byId } = mountSection(dom);
  assert.equal(section.focusField('deck-rule-min-size'), true);
  assert.equal(section.element.open, true);
  assert.equal(dom.document.activeElement, byId('deck-rule-min-size'));
  assert.equal(section.focusField('no-such-field'), false);
}));

const rulesPath = new URL('../tools/score-studio/deckRules.json', import.meta.url);
const SAVE_INDENT = 2;

test('saving the defaults rewrites only the defaults and leaves the rest of the file as it was', () =>
{
  const fileText = readFileSync(rulesPath, 'utf8');
  const file = JSON.parse(fileText);
  assert.equal(DefaultsFileText(fileText, file.defaults, SAVE_INDENT), fileText);
  const changed = DefaultsFileText(fileText, { ...file.defaults, maxSize: 50 }, SAVE_INDENT);
  const expected = {
    ...file,
    defaults: {
      ...file.defaults,
      maxSize: 50,
    },
  };
  assert.deepEqual(JSON.parse(changed), expected);
  assert.equal(changed.split('\n').length, fileText.split('\n').length);
});

test('the content API may read and save the rules file', () =>
{
  assert.equal(IsEditableContentPath(fixture.save.path), true);
  assert.equal(fixture.save.path, JSON.parse(readFileSync(rulesPath, 'utf8')).save.path);
});
