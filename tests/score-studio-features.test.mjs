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
const DOCK_FAMILIES = read('dock/dockPanes.json').families;
// The pane entries the dock read from dockPanes.json before panes came from features.
const OLD_PANE_ENTRIES = {
  "cards": {
    "family": "document",
    "titleKey": "dock.panes.cards",
    "mount": "#tab-cards",
    "tab": "cards"
  },
  "items": {
    "family": "document",
    "titleKey": "dock.panes.items",
    "mount": "#tab-items",
    "tab": "items"
  },
  "effects": {
    "family": "document",
    "titleKey": "dock.panes.effects",
    "mount": "#tab-effects",
    "tab": "effects"
  },
  "sandbox": {
    "family": "document",
    "titleKey": "dock.panes.sandbox",
    "mount": "#tab-sandbox",
    "tab": "sandbox"
  },
  "play": {
    "family": "document",
    "titleKey": "dock.panes.play",
    "mount": "#tab-play",
    "tab": "play"
  },
  "properties": {
    "family": "inspector",
    "titleKey": "dock.panes.properties",
    "mount": "#studio-customization-pane",
    "home": "right",
    "role": "customization",
    "ownHeader": true
  },
  "deploy": {
    "family": "tool",
    "titleKey": "dock.panes.deploy",
    "mount": "#studio-deploy-lists-pane",
    "home": "left",
    "role": "deployLists"
  }
};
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
  const built = BuildDockRegistry(DOCK_FAMILIES, on());
  assert.deepEqual(built.panes, OLD_PANE_ENTRIES);
  assert.deepEqual(Object.keys(built.panes), Object.keys(OLD_PANE_ENTRIES));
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

const {
  InitFeatures,
  OnFeaturesChanged,
  RegisterFeature,
  ResolvedFeatures,
  SetFeatureEnabled,
  UnregisterFeature,
} = await import('../tools/score-studio/studio/features/featureRegistry.js');

const NOTES = {
  id: 'notes',
  titleKey: 'dock.panes.notes',
  hosts: ['pane'],
  defaultHost: 'pane',
  family: 'document',
  content: { pane: '#tab-notes' },
};
const resolvedIds = () => ids(ResolvedFeatures());

function freshRegistry()
{
  InitFeatures({});
}

test('a feature registered at runtime joins the list, in place when it replaces one', () =>
{
  freshRegistry();
  const before = resolvedIds();
  RegisterFeature(NOTES);
  assert.deepEqual(resolvedIds(), [...before, 'notes']);
  RegisterFeature({ ...NOTES, titleKey: 'dock.panes.other' });
  assert.deepEqual(resolvedIds(), [...before, 'notes'], 'the same id replaces the entry');
  assert.equal(ResolvedFeatures().at(-1).titleKey, 'dock.panes.other');
  RegisterFeature({ ...ResolvedFeatures().find((entry) => entry.id === 'cards'), titleKey: 'x' });
  assert.deepEqual(resolvedIds(), [...before, 'notes'], 'replacing a built-in keeps its place');
  assert.equal(ResolvedFeatures().find((entry) => entry.id === 'cards').titleKey, 'x');
  UnregisterFeature('notes');
  InitFeatures({});
});

test('a feature unregistered at runtime leaves the list, built-in or not, until registered again', () =>
{
  freshRegistry();
  const before = resolvedIds();
  UnregisterFeature('effects');
  assert.deepEqual(resolvedIds(), before.filter((id) => id !== 'effects'));
  assert.equal(UnregisterFeature('nothing'), false);
  const effects = FEATURES.find((entry) => entry.id === 'effects');
  RegisterFeature(effects);
  assert.deepEqual(resolvedIds().sort(), before.sort());
  InitFeatures({});
});

test('listeners hear every change, and stop when they unsubscribe', () =>
{
  freshRegistry();
  const heard = [];
  const stop = OnFeaturesChanged(() => heard.push(resolvedIds().length));
  const count = resolvedIds().length;
  RegisterFeature(NOTES);
  UnregisterFeature('notes');
  SetFeatureEnabled('cards', false);
  SetFeatureEnabled('cards', true);
  assert.deepEqual(heard, [count + 1, count, count - 1, count]);
  stop();
  RegisterFeature(NOTES);
  assert.equal(heard.length, 4);
  UnregisterFeature('notes');
  InitFeatures({});
});

test('switching a feature off keeps it known, and a feature that requires it goes too', () =>
{
  freshRegistry();
  RegisterFeature({ ...NOTES, requires: ['cards'] });
  SetFeatureEnabled('cards', false);
  assert.equal(resolvedIds().includes('cards'), false);
  assert.equal(resolvedIds().includes('notes'), false);
  SetFeatureEnabled('cards', true);
  assert.equal(resolvedIds().includes('notes'), true);
  UnregisterFeature('notes');
  InitFeatures({});
});
