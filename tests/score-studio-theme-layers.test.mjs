// One z-index scale in tokens.css: the dock's floats, flyouts and overlay sit below popovers and
// menus, so a toolbar popover or a menu is never painted under a floating window or a flyout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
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
  const css = ['dockFloats.css', 'dockEdges.css'].map(read).join(String.fromCharCode(10));
  assert.match(css, /dockws-floats\s*\{[^}]*z-index:\s*var\(--z-dock-float\)/);
  assert.match(css, /is-flyout\s*\{[^}]*z-index:\s*var\(--z-flyout\)/);
  assert.match(css, /dockws-overlay\s*\{[^}]*z-index:\s*var\(--z-dock-overlay\)/);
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

test('the link blue and the select caret live in tokens.css, not typed into rules', () =>
{
  const tokens = read('tokens.css');
  assert.match(tokens, /--link:\s*#9db9ff/);
  assert.match(tokens, /--select-caret:\s*url\(/);
  const files = readdirSync(fileURLToPath(new URL('../tools/score-studio/studio/theme/', import.meta.url)))
    .filter((name) => name.endsWith('.css') && name !== 'tokens.css');
  for (const name of files)
  {
    const css = read(name);
    assert.equal(/#9db9ff/i.test(css), false, `${name} uses var(--link)`);
    assert.equal(/%238a92a6/i.test(css), false, `${name} uses var(--select-caret)`);
  }
});

test('the theme files put every opening brace on its own line (Allman)', () =>
{
  for (const name of ['tools.css', 'dockFrame.css', 'dockTabs.css', 'dockEdges.css', 'dockFloats.css', 'deploy.css'])
  {
    const lines = read(name).split(/\r?\n/);
    const offenders = lines
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => !/^\s*\/\*/.test(line) && line.includes('{') && line.trim() !== '{');
    assert.deepEqual(offenders.slice(0, 3), [], `${name}: a brace shares its line`);
  }
});
