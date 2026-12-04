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

test('tokens.css holds the link blue and the select caret', () =>
{
  const tokens = read('tokens.css');
  assert.match(tokens, /--link:\s*#9db9ff/);
  assert.match(tokens, /--select-caret:\s*url\(/);
});
