import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BuildPaneFacts } from '../tools/score-studio/studio/paneActionFacts.js';
import {
  PaneMenuItems,
  PaneStripRows,
} from '../tools/score-studio/studio/paneActionModel.js';

const table = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/paneActions.json', import.meta.url),
  'utf8',
));
const cases = JSON.parse(readFileSync(
  new URL('./fixtures/pane-actions-cases.json', import.meta.url),
  'utf8',
));

function factsFor(entry)
{
  return BuildPaneFacts({
    ...entry.input,
    decks: cases.decks,
    templates: cases.templates,
  });
}

for (const entry of cases.cases)
{
  test(`pane strip rules: ${entry.name}`, () =>
  {
    const facts = factsFor(entry);
    const rows = PaneStripRows(table, facts);
    assert.deepEqual(rows.filter(row => row.enabled).map(row => row.id), entry.on);
    assert.deepEqual(rows.filter(row => row.lit).map(row => row.id), entry.lit);
    assert.ok(rows.every(row => row.glyph && row.title));
    const addItems = PaneMenuItems(table, 'addToDeck', facts);
    assert.deepEqual(
      addItems.map(item => ({ id: item.id, enabled: item.enabled })),
      entry.addMenu,
    );
    const removeItems = PaneMenuItems(table, 'removeFromDeck', facts);
    const removeIds = removeItems.filter(item => item.action).map(item => item.id);
    assert.deepEqual(removeIds, entry.removeMenu);
  });
}

test('the strip table names only actions, facts and menus that exist', () =>
{
  const facts = factsFor(cases.cases[0]);
  for (const control of table.actions)
  {
    assert.ok(control.glyph && control.titleKey, control.id);
    if (control.enabledFact)
    {
      assert.ok(control.enabledFact in facts, control.enabledFact);
    }
    if (control.kind === 'menu')
    {
      assert.ok(table.menus[control.menu], control.menu);
    }
  }
});

test('the template menu offers New card from template then one Apply item per template', () =>
{
  const facts = factsFor(cases.cases[0]);
  const items = PaneMenuItems(table, 'loadTemplate', facts);
  assert.equal(items[0].action, 'newFromTemplate');
  const applies = items.filter(item => item.action === 'applyTemplate');
  assert.deepEqual(applies.map(item => item.args.id), ['template.one']);
  const none = PaneMenuItems(table, 'loadTemplate', { ...facts, templates: [] });
  assert.equal(none.some(item => item.action === 'applyTemplate'), false);
});

test('Reset lives in the more menu and follows the canReset fact', () =>
{
  const [first, second] = cases.cases;
  const resetOf = entry => PaneMenuItems(table, 'more', factsFor(entry))
    .find(item => item.id === 'reset');
  assert.equal(resetOf(first).enabled, false);
  assert.equal(resetOf(second).enabled, true);
});
