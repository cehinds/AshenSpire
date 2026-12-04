// The dock kit's pure parts: drop zones, ghosts, size clamps, splitters and saved layouts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ClampSize,
  DefaultLayout,
  HitTestZone,
  NormalizeLayout,
  ParseLayout,
  SizeFromPointer,
  ZoneGhostRect,
} from '../tools/score-studio/studio/kit/dockGeometry.js';

const config = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/kit/dockablePane.json', import.meta.url),
  'utf8',
));
const workspace = {
  left: 0,
  top: 40,
  width: 1000,
  height: 800,
};
const HERE = 'floating';

function zoneAt(fractionX, fractionY)
{
  return HitTestZone(
    {
      x: workspace.left + (fractionX * workspace.width),
      y: workspace.top + (fractionY * workspace.height),
    },
    workspace,
    config,
  );
}

test('the pointer picks the zone its position names, in the configured order', () =>
{
  assert.equal(zoneAt(0.3, 0.9), 'bottomDrawer');
  assert.equal(zoneAt(0.05, 0.5), 'dockLeft');
  assert.equal(zoneAt(0.9, 0.6), 'splitBottom');
  assert.equal(zoneAt(0.9, 0.2), 'fullRight');
  assert.equal(zoneAt(0.5, 0.4), HERE);
  assert.equal(zoneAt(0.9, 0.95), 'splitBottom', 'the right column wins over the drawer');
});

test('an empty workspace falls back to the catch-all zone', () =>
{
  const zone = HitTestZone(
    {
      x: 5,
      y: 5,
    },
    {
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    },
    config,
  );
  assert.equal(zone, HERE);
});

test('a zone ghost is its fractions of the workspace in page pixels', () =>
{
  assert.deepEqual(
    ZoneGhostRect('splitBottom', workspace, config),
    {
      left: 700,
      top: 440,
      width: 300,
      height: 400,
    },
  );
  assert.equal(ZoneGhostRect('nowhere', workspace, config), null);
});

test('clamping holds a size inside its bounds and replaces a non-number with the default', () =>
{
  const bounds = config.sizes.dockLeft;
  assert.equal(ClampSize(10, bounds), bounds.min);
  assert.equal(ClampSize(99999, bounds), bounds.max);
  assert.equal(ClampSize(400, bounds), 400);
  assert.equal(ClampSize('wide', bounds), bounds.default);
  assert.equal(ClampSize(Number.NaN, bounds), bounds.default);
});

test('a splitter drag measures from its own edge and clamps to the bounds', () =>
{
  const column = {
    left: 700,
    top: 40,
    right: 1000,
    bottom: 840,
    width: 300,
    height: 800,
  };
  const halfway = SizeFromPointer(
    'splitBottom',
    {
      x: 0,
      y: 440,
    },
    column,
    config,
  );
  assert.equal(halfway, 0.5);
  const tooTall = SizeFromPointer(
    'splitBottom',
    {
      x: 0,
      y: 50,
    },
    column,
    config,
  );
  assert.equal(tooTall, config.sizes.splitBottom.max);
  const left = SizeFromPointer(
    'dockLeft',
    {
      x: 500,
      y: 0,
    },
    {
      ...workspace,
      right: 1000,
      bottom: 840,
    },
    config,
  );
  assert.equal(left, 500);
  assert.equal(
    SizeFromPointer(
      'floating',
      {
        x: 0,
        y: 0,
      },
      column,
      config,
    ),
    null,
  );
});

test('a stored layout is made safe: unknown modes, stray sizes and floating as last dock', () =>
{
  const layout = NormalizeLayout(
    {
      mode: 'sideways',
      lastDocked: 'floating',
      sizes: {
        dockLeft: 5,
        bottomDrawer: 'tall',
      },
    },
    config,
  );
  assert.equal(layout.mode, config.defaultMode);
  assert.equal(layout.lastDocked, config.fallbackDockedMode);
  assert.equal(layout.sizes.dockLeft, config.sizes.dockLeft.min);
  assert.equal(layout.sizes.bottomDrawer, config.sizes.bottomDrawer.default);
  assert.equal(layout.sizes.splitBottom, config.sizes.splitBottom.default);
});

test('unreadable stored text gives the default layout, readable text keeps its mode', () =>
{
  assert.deepEqual(ParseLayout('{not json', config), DefaultLayout(config));
  assert.deepEqual(ParseLayout('null', config), DefaultLayout(config));
  const kept = ParseLayout(JSON.stringify({ mode: 'bottomDrawer' }), config);
  assert.equal(kept.mode, 'bottomDrawer');
});
