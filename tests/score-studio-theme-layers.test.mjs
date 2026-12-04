// One z-index scale in tokens.css: the dock's floats, flyouts and overlay sit below popovers and
// menus, so a toolbar popover or a menu is never painted under a floating window or a flyout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const themeFile = (name) => fileURLToPath(new URL(`../tools/score-studio/studio/theme/${name}`, import.meta.url));
const read = (name) => readFileSync(themeFile(name), 'utf8');
const LAYERS = ['row', 'dock-float', 'flyout', 'dock-overlay', 'popover', 'menu', 'dialog'];

function layerValues()
{
  const tokens = read('tokens.css');
  return Object.fromEntries(LAYERS.map((name) =>
  {
    const match = tokens.match(new RegExp(String.raw`--z-${name}:\s*(\d+)`));
    assert.ok(match, `--z-${name} is a token`);
    return [name, Number(match[1])];
  }));
}

test('the layers rise in the order row, floats, flyout, overlay, popovers, menus, dialogs', () =>
{
  const values = layerValues();
  const order = LAYERS.map((name) => values[name]);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(new Set(order).size, order.length, 'no two layers share a value');
});

test('the dock stacks its floats, flyout and overlay on the scale, not on typed numbers', () =>
{
  const css = read('dock.css');
  assert.match(css, /dockws-floats \{[^}]*z-index:\s*var\(--z-dock-float\)/);
  assert.match(css, /is-flyout \{[^}]*z-index:\s*var\(--z-flyout\)/);
  assert.match(css, /dockws-overlay \{[^}]*z-index:\s*var\(--z-dock-overlay\)/);
});

test("row B sits above the dock's layers, so its popovers paint over floats and flyouts", () =>
{
  const values = layerValues();
  const css = read('toolbar.css');
  assert.match(css, /\.b-row\s*\{[^}]*z-index:\s*var\(--z-popover\)/);
  assert.ok(values.popover > values['dock-overlay']);
  assert.ok(values.popover > values.flyout);
  assert.ok(values.popover > values['dock-float']);
});
