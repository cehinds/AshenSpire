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

// Features that ship switched off until someone turns them on in Settings.
const OFF_BY_DEFAULT = ['history', 'git'];

test('every feature but the optional ones is on by default and ids are unique', () =>
{
  assert.deepEqual(
    FEATURES.filter((feature) => !on().some((entry) => entry.id === feature.id)).map((feature) => feature.id),
    OFF_BY_DEFAULT,
  );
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

test('a feature unregistered at runtime leaves the list until registered again', () =>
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
  SetFeatureEnabled('sandbox', false);
  SetFeatureEnabled('sandbox', true);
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
  RegisterFeature({ ...NOTES, requires: ['sandbox'] });
  SetFeatureEnabled('sandbox', false);
  assert.equal(resolvedIds().includes('sandbox'), false);
  assert.equal(resolvedIds().includes('notes'), false);
  SetFeatureEnabled('sandbox', true);
  assert.equal(resolvedIds().includes('notes'), true);
  UnregisterFeature('notes');
  InitFeatures({});
});

const {
  DescribeFeature,
} = await import('../tools/score-studio/studio/features/features.js');
const {
  EnabledFeatureIds,
  SetFeaturePersistence,
} = await import('../tools/score-studio/studio/features/featureRegistry.js');

test('core features cannot be switched off, by the list or by their own entry', () =>
{
  const entries = [
    { id: 'must', core: true, enabled: false },
    { id: 'also', core: true },
    { id: 'plain' },
  ];
  const resolved = ResolveFeatures({ features: entries, disabled: ['must', 'also', 'plain'] });
  assert.deepEqual(ids(resolved), ['must', 'also']);
});

test('the features of the seed that Studio needs are core', () =>
{
  const core = FEATURES.filter((entry) => entry.core).map((entry) => entry.id);
  assert.deepEqual(core, ['cards', 'items', 'properties', 'propertiesView']);
});

test('a feature that is off in its entry can be switched on from Settings', () =>
{
  const entries = [{ id: 'quiet', enabled: false }, { id: 'loud' }];
  assert.deepEqual(ids(ResolveFeatures({ features: entries })), ['loud']);
  const forced = ResolveFeatures({ features: entries, enabled: ['quiet'] });
  assert.deepEqual(ids(forced), ['quiet', 'loud']);
  const both = ResolveFeatures({ features: entries, enabled: ['quiet'], disabled: ['quiet'] });
  assert.deepEqual(ids(both), ['loud']);
});

test('the registry switches a feature on in both directions and keeps both lists', () =>
{
  InitFeatures({});
  RegisterFeature({ id: 'quiet', enabled: false, hosts: ['pane'] });
  const written = [];
  SetFeaturePersistence((disabled, enabled) => written.push({ disabled, enabled }));
  assert.equal(resolvedIds().includes('quiet'), false);
  assert.equal(SetFeatureEnabled('quiet', true), true);
  assert.equal(resolvedIds().includes('quiet'), true);
  assert.deepEqual(EnabledFeatureIds(), ['quiet']);
  assert.equal(SetFeatureEnabled('quiet', false), true);
  assert.equal(resolvedIds().includes('quiet'), false);
  assert.deepEqual(EnabledFeatureIds(), []);
  assert.deepEqual(written.at(-1), { disabled: ['quiet'], enabled: [] });
  UnregisterFeature('quiet');
  SetFeaturePersistence(null);
  InitFeatures({});
});

test('a core feature stays on, says no, and tells nobody', () =>
{
  InitFeatures({});
  let heard = 0;
  const stop = OnFeaturesChanged(() => { heard += 1; });
  assert.equal(SetFeatureEnabled('cards', false), false);
  assert.equal(resolvedIds().includes('cards'), true);
  assert.equal(heard, 0);
  stop();
  InitFeatures({ disabled: ['cards', 'items'] });
  assert.equal(resolvedIds().includes('cards'), true, 'a stored choice cannot brick Studio either');
  InitFeatures({});
});

test('a feature is described as core, wanted, on, or held back by what it requires', () =>
{
  const entries = [
    { id: 'base' },
    { id: 'core', core: true },
    { id: 'child', requires: ['base', 'other'] },
    { id: 'other' },
  ];
  const state = (id, extra = {}) => DescribeFeature(
    entries.find((entry) => entry.id === id),
    { known: entries, ...extra },
  );
  const resolved = ResolveFeatures({ features: entries, disabled: ['other'] });
  const shape = (isCore, wanted, isOn, blockedBy) => ({ isCore, wanted, isOn, blockedBy });
  const off = { resolved, disabled: ['other'] };
  assert.deepEqual(state('core', { resolved, disabled: [] }), shape(true, true, true, []));
  assert.deepEqual(state('child', off), shape(false, true, false, ['other']));
  assert.deepEqual(state('other', off), shape(false, false, false, []));
  assert.deepEqual(state('base', off), shape(false, true, true, []));
});
