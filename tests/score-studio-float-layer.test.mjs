// The floats layer is its own stacking context at the floating-pane layer, so raising windows
// by --float-order can never reach the top bar or gallery toolbar layers above it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import layerData from '../tools/score-studio/studio/workspace/config/layers.json' with { type: 'json' };

const css = readFileSync(
  new URL('../tools/score-studio/studio/workspace/floatOrder.css', import.meta.url),
  'utf8',
);
const rule = (selector) => css.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`))[1];

test('#floats is a positioned layer at the floating-panes z-index', () =>
{
  const layer = rule('#floats');
  assert.match(layer, /position:\s*absolute/);
  assert.match(layer, /z-index:\s*var\(--z-floatingPanes/);
  assert.ok(layerData.layers.floatingPanes < layerData.layers.galleryToolbar);
});

test('a float orders itself only inside the layer, never by the global z-index', () =>
{
  const win = rule('\\.float-win');
  assert.match(win, /z-index:\s*var\(--float-order/);
  assert.doesNotMatch(win, /z-floatingPanes/);
});
