import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import { ApplyTemplateFields } from '../tools/score-studio/cardTemplates.js';
import { PaneStrip } from '../tools/score-studio/studio/paneActionStrip.js';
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

test('applying a template replaces the kept fields and leaves id, name and flags', () =>
{
  const card = structuredClone(cases.templateApply.card);
  const template = structuredClone(cases.templateApply.template);
  const expectedEffects = structuredClone(template.card.effects);
  ApplyTemplateFields(card, template);
  assert.equal(card.id, cases.templateApply.card.id);
  assert.equal(card.name, cases.templateApply.card.name);
  assert.equal(card._edited, cases.templateApply.card._edited);
  assert.equal(card.cost, template.card.cost);
  assert.equal(card.keywords, undefined);
  assert.deepEqual(card.effects, expectedEffects);
  template.card.effects[0].op = 'changed';
  assert.equal(card.effects[0].op, expectedEffects[0].op);
});

test('the strip draws one control per row, opens a menu and runs the chosen item', () => withKitDom(dom =>
{
  const { document: doc } = dom;
  const strip = doc.createElement('div');
  doc.body.append(strip);
  const calls = [];
  const facts = factsFor(cases.cases[0]);
  const paneStrip = new PaneStrip({
    doc,
    strip,
    table,
    getFacts: () => facts,
    run: (action, args) => calls.push([action, args]),
  });
  paneStrip.render();
  assert.equal(strip.querySelectorAll('button.pane-action').length, table.actions.length);
  const save = strip.querySelector('#pane-action-save');
  assert.equal(save.disabled, false);
  assert.ok(save.classList.contains('is-dirty'));
  save.click();
  const add = strip.querySelector('#pane-action-addToDeck');
  add.click();
  const openMenus = () => [...strip.querySelectorAll('.pane-action-menu')]
    .filter(menu => !menu.hidden);
  const [popup] = openMenus();
  const items = [...popup.querySelectorAll('[role="menuitem"]')];
  assert.deepEqual(items.map(item => item.disabled), [true, true, false]);
  items[2].click();
  assert.deepEqual(calls, [['save', {}], ['addToDeck', { id: 'deck.other' }]]);
  assert.equal(openMenus().length, 0);
}));

test('Save is off while a save runs', () =>
{
  const input = cases.cases[0].input;
  const idle = BuildPaneFacts({ ...input, saving: false, decks: cases.decks, templates: [] });
  const busy = BuildPaneFacts({ ...input, saving: true, decks: cases.decks, templates: [] });
  const saveOn = facts => PaneStripRows(table, facts).find(row => row.id === 'save').enabled;
  assert.equal(saveOn(idle), true);
  assert.equal(saveOn(busy), false);
});

test('Escape closes an open menu and is consumed; a render keeps the menu open', () => withKitDom(dom =>
{
  const { document: doc } = dom;
  const strip = doc.createElement('div');
  doc.body.append(strip);
  const facts = factsFor(cases.cases[0]);
  const paneStrip = new PaneStrip({ doc, strip, table, getFacts: () => facts, run: () => {} });
  paneStrip.render();
  const openMenus = () => [...strip.querySelectorAll('.pane-action-menu')].filter(menu => !menu.hidden);
  strip.querySelector('#pane-action-addToDeck').click();
  paneStrip.render();
  assert.equal(openMenus().length, 1);
  const escape = new dom.Event('keydown', { bubbles: true, cancelable: true });
  escape.key = 'Escape';
  strip.dispatchEvent(escape);
  assert.equal(escape.defaultPrevented, true);
  assert.equal(openMenus().length, 0);
  const second = new dom.Event('keydown', { bubbles: true, cancelable: true });
  second.key = 'Escape';
  strip.dispatchEvent(second);
  assert.equal(second.defaultPrevented, false);
}));

test('Apply template keeps the card name by skipping the auto-name step', () =>
{
  const source = readFileSync(
    new URL('../tools/score-studio/studio/paneActionHandlers.js', import.meta.url),
    'utf8',
  );
  assert.match(source, /ApplyTemplateFields\(def, template\),\s*\{ autoName: false \}/);
});

test('Save refuses a second run and the strip is told while one is under way', () =>
{
  const source = readFileSync(
    new URL('../tools/score-studio/studio/cardSaveButton.js', import.meta.url),
    'utf8',
  );
  assert.match(source, /async run\(\)\s*\{\s*if \(this\.#saving\)\s*\{\s*return;/);
});

test('Rebalance power is in the more menu beside Reset', () =>
{
  const items = PaneMenuItems(table, 'more', factsFor(cases.cases[0]));
  const rebalance = items.find(item => item.id === 'rebalance');
  assert.equal(rebalance.action, 'rebalance');
  assert.equal(rebalance.enabled, true);
});

const saveMenu = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/cardSaveButton.json', import.meta.url),
  'utf8',
)).menu;

test('the Save menu lists its groups in order and disables items with a reason', () =>
{
  const facts = factsFor(cases.cases[1]);
  const items = PaneMenuItems(saveMenu, 'save', facts);
  const ids = items.filter(item => item.action).map(item => item.action);
  assert.deepEqual(
    [...new Set(ids)],
    ['save', 'saveAs', 'saveToDeck', 'saveTemplate', 'revert', 'exportJson', 'copyJson', 'publish'],
  );
  const byId = Object.fromEntries(items.filter(item => item.id).map(item => [item.id, item]));
  assert.equal(byId.save.shortcut, 'Ctrl+S');
  assert.equal(byId.saveAs.shortcut, 'Ctrl+Shift+S');
  assert.equal(byId.save.enabled, false);
  assert.ok(byId.save.hint);
  assert.equal(byId.revert.enabled, false);
  assert.equal(byId.publish.enabled, false);
  assert.ok(byId.publish.hint);
  assert.equal(items.filter(item => item.separator).length, 3);
});

test('Revert turns on once the card is unsaved and has a saved version', () =>
{
  const input = { ...cases.cases[0].input, canRevert: true };
  const facts = BuildPaneFacts({ ...input, decks: cases.decks, templates: [] });
  const revert = PaneMenuItems(saveMenu, 'save', facts).find(item => item.id === 'revert');
  assert.equal(revert.enabled, true);
  const toDeck = PaneMenuItems(saveMenu, 'save', facts).filter(item => item.action === 'saveToDeck');
  assert.deepEqual(toDeck.map(item => item.enabled), [true]);
});
