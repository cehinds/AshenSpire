// The feature registry: what is on, the panes and the Properties views it gives, and that today's
// registry reproduces today's dock panes and Properties views exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AvailableViews,
  PaneFeatures,
  ResolveFeatures,
  ViewFeatures,
  ViewId,
} from '../tools/score-studio/studio/features/features.js';
import { BuildDockRegistry } from '../tools/score-studio/studio/dock/dockRegistry.js';

const read = (path) => JSON.parse(
  readFileSync(new URL(`../tools/score-studio/studio/${path}`, import.meta.url), 'utf8'),
);
const FEATURES = read('features/features.json').features;
const DOCK_PANES = read('dock/dockPanes.json');
const OLD_VIEWS = ['properties', 'design', 'weights', 'decks', 'icons', 'rules', 'play'];
const OLD_PANES = ['cards', 'items', 'effects', 'sandbox', 'play', 'properties', 'deploy'];
const on = (overrides = {}) => ResolveFeatures({ features: FEATURES, ...overrides });
const ids = (list) => list.map((entry) => entry.id);

test('every feature is on by default and ids are unique', () =>
{
  assert.equal(on().length, FEATURES.length);
  assert.equal(new Set(ids(FEATURES)).size, FEATURES.length);
});

test('the panes are the dock panes of today, in the same order', () =>
{
  assert.deepEqual(ids(PaneFeatures(on())), OLD_PANES);
});

test('the views are the Properties views of today, in the same order', () =>
{
  assert.deepEqual(ViewFeatures(on()).map(ViewId), OLD_VIEWS);
});

test('the registry reproduces the pane entries the dock used to read from dockPanes.json', () =>
{
  const built = BuildDockRegistry(DOCK_PANES.families, on());
  assert.deepEqual(built.panes, DOCK_PANES.panes);
  assert.deepEqual(Object.keys(built.panes), Object.keys(DOCK_PANES.panes));
});

test('a feature switched off in its entry, in Settings or by its module is gone', () =>
{
  const entries = [
    { id: 'a', enabled: false },
    { id: 'b' },
    { id: 'c' },
    { id: 'd', module: 'mod' },
    { id: 'e', module: 'other' },
  ];
  const resolve = (extra) => ids(ResolveFeatures({ features: entries, ...extra }));
  assert.deepEqual(resolve({}), ['b', 'c', 'd', 'e']);
  assert.deepEqual(resolve({ disabled: ['c'] }), ['b', 'd', 'e']);
  assert.deepEqual(resolve({ modules: [{ id: 'mod', enabled: false }] }), ['b', 'c', 'e']);
  assert.deepEqual(resolve({ modules: [{ id: 'mod', enabled: true }] }), ['b', 'c', 'd', 'e']);
});

test('a feature goes with a feature it requires, down a chain', () =>
{
  const entries = [
    { id: 'base' },
    { id: 'middle', requires: ['base'] },
    { id: 'top', requires: ['middle'] },
    { id: 'lost', requires: ['missing'] },
  ];
  assert.deepEqual(ids(ResolveFeatures({ features: entries })), ['base', 'middle', 'top']);
  assert.deepEqual(ids(ResolveFeatures({ features: entries, disabled: ['base'] })), []);
  const withoutTop = ResolveFeatures({ features: entries, disabled: ['top'] });
  assert.deepEqual(ids(withoutTop), ['base', 'middle']);
});

test('a repeated id keeps the first entry', () =>
{
  const resolved = ResolveFeatures({ features: [{ id: 'a', mark: 1 }, { id: 'a', mark: 2 }] });
  assert.deepEqual(resolved, [{ id: 'a', mark: 1 }]);
});

test('a feature that is a pane and a view lives in one place', () =>
{
  const resolved = on();
  assert.deepEqual(AvailableViews(resolved).map(ViewId), OLD_VIEWS, 'with no pane shown');
  const withPlayPane = AvailableViews(resolved, (id) => id === 'play').map(ViewId);
  assert.deepEqual(withPlayPane, ['properties', 'design', 'weights', 'decks', 'icons', 'rules']);
  const viewOnlyShown = AvailableViews(resolved, (id) => id === 'design').map(ViewId);
  assert.deepEqual(viewOnlyShown, OLD_VIEWS, 'a view with no pane host is never hidden');
});

test('views are sorted by viewOrder, whatever order the entries come in', () =>
{
  const entries = [
    { id: 'late', hosts: ['view'], viewOrder: 9 },
    { id: 'early', hosts: ['view'], viewOrder: 1 },
    { id: 'paneOnly', hosts: ['pane'] },
  ];
  assert.deepEqual(ids(ViewFeatures(entries)), ['early', 'late']);
});
