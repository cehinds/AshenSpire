// The dock follows the feature registry: the panes it makes, the panels it takes over, and a
// saved layout that names a feature that is off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withKitDom } from './helpers/dom.mjs';
import {
  fakeStudioPage,
  memoryStorage,
  startWorkspace,
} from './helpers/dock-workspace-fixture.mjs';
import { InitFeatures } from '../tools/score-studio/studio/features/featureRegistry.js';

const FAMILIES_FILE = fileURLToPath(
  new URL('../tools/score-studio/studio/dock/dockPanes.json', import.meta.url),
);
const families = JSON.parse(readFileSync(FAMILIES_FILE, 'utf8'));

test('dockPanes.json holds the pane families only; the panes come from the features', () =>
{
  assert.equal(families.panes, undefined);
  assert.deepEqual(Object.keys(families.families).sort(), [
    'document',
    'inspector',
    'pane',
    'section',
    'tool',
  ]);
});

test('a feature that is off has no pane, its panel stays where it was and the layout copes', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({ disabled: ['effects'] });
    try
    {
      const { main } = fakeStudioPage(dom);
      const started = startWorkspace(memoryStorage());
      assert.equal(started.panes.has('effects'), false);
      assert.equal(started.registry.panes.effects, undefined);
      assert.equal(started.layout.FindGroup('effects'), null);
      assert.equal(dom.document.getElementById('tab-effects').parentNode, main);
      assert.deepEqual(
        started.layout.nodes.T1.children,
        ['cards', 'items', 'sandbox', 'play'],
      );
    }
    finally
    {
      InitFeatures({});
    }
  });
});

test('a saved layout that names a feature that is now off is repaired without it', () =>
{
  const storage = memoryStorage();
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    startWorkspace(storage);
  });
  withKitDom((dom) =>
  {
    InitFeatures({ disabled: ['sandbox'] });
    try
    {
      fakeStudioPage(dom);
      const started = startWorkspace(storage);
      assert.equal(started.layout.FindGroup('sandbox'), null);
      assert.equal(started.layout.IsHidden('sandbox'), false);
      assert.ok(started.layout.FindGroup('cards'));
    }
    finally
    {
      InitFeatures({});
    }
  });
});

test('switching off Deploy empties its zone, and a core feature cannot be switched off', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({ disabled: ['deploy', 'properties', 'cards'] });
    try
    {
      fakeStudioPage(dom);
      const started = startWorkspace(memoryStorage());
      assert.deepEqual(
        [...started.panes.keys()],
        ['cards', 'items', 'effects', 'sandbox', 'play', 'properties'],
      );
      assert.deepEqual(started.layout.zones.left, []);
      assert.equal(started.layout.zones.right.length, 1);
    }
    finally
    {
      InitFeatures({});
    }
  });
});
