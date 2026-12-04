// The Window menu hides its old Tabs group while the dock is on (Panes replaces it) and shows
// it again when the dock goes: the table flags the entries, the builder marks them, CSS hides.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import { MarkHideWhenDock } from '../tools/score-studio/studio/menuHideWhenDock.js';

const STUDIO = '../tools/score-studio/studio/';
const read = (name) => readFileSync(new URL(`${STUDIO}${name}`, import.meta.url), 'utf8');
const table = JSON.parse(read('menuCommands.json'));
const css = read('dock/dockWorkspace.css');
const windowMenu = table.menus.find((menu) => menu.id === 'window');

test('the Tabs group of the Window menu is flagged, and Editor panes and the rest are not', () =>
{
  const flagged = windowMenu.entries.filter((entry) => entry.hideWhenDock);
  assert.equal(flagged[0].labelKey, 'menus.windowMenu.tabs');
  assert.deepEqual(
    flagged.slice(1).map((entry) => entry.id),
    [
      'menu-window-cards',
      'menu-window-items',
      'menu-window-weights',
      'menu-window-art',
      'menu-window-effects',
      'menu-window-sandbox',
      'menu-window-play',
      'menu-window-content',
    ],
  );
  const panesKey = 'menus.windowMenu.panes';
  const panesGroup = windowMenu.entries.find((entry) => entry.labelKey === panesKey);
  assert.equal(panesGroup.hideWhenDock, undefined);
  const properties = windowMenu.entries.find((entry) => entry.id === 'menu-window-properties');
  assert.equal(properties.hideWhenDock, undefined);
  const others = table.menus.filter((menu) => menu.id !== 'window')
    .flatMap((menu) => menu.entries)
    .filter((entry) => entry.hideWhenDock);
  assert.deepEqual(others, []);
});

test('MarkHideWhenDock marks the element just built for a flagged entry, and no other', () =>
{
  withKitDom((dom) =>
  {
    const panel = dom.document.createElement('div');
    const first = dom.document.createElement('button');
    panel.append(first);
    MarkHideWhenDock(panel, { hideWhenDock: true }, table.hideWhenDockAttribute);
    assert.equal(first.hasAttribute(table.hideWhenDockAttribute), true);
    const second = dom.document.createElement('button');
    panel.append(second);
    MarkHideWhenDock(panel, {}, table.hideWhenDockAttribute);
    assert.equal(second.hasAttribute(table.hideWhenDockAttribute), false);
    MarkHideWhenDock(dom.document.createElement('div'), { hideWhenDock: true }, 'x');
  });
});

test('the stylesheet hides marked entries only while the dock is on', () =>
{
  const attribute = table.hideWhenDockAttribute;
  const selector = `body\\.dock-workspace-on \\[${attribute}\\]`;
  const rule = new RegExp(`${selector}\\s*\\{[^}]*display:\\s*none`);
  assert.match(css, rule);
  assert.doesNotMatch(css.replace(rule, ''), new RegExp(`\\[${attribute}\\]`));
});
