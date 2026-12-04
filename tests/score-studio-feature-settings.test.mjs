// Switching features on and off in Settings: kept between sessions, and applied live.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';

globalThis.location ??= { hostname: 'localhost', search: '' };
globalThis.localStorage ??= {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
const {
  DisabledFeatureIds,
  InitFeatures,
  KnownFeatures,
  ResolvedFeatures,
  RegisterFeature,
  SetFeatureEnabled,
  SetFeaturePersistence,
} = await import('../tools/score-studio/studio/features/featureRegistry.js');
const { CreateAdvancedSettings } = await import('../tools/score-studio/advancedSettings.js');

const ids = (list) => list.map((entry) => entry.id);

test('a change in Settings is handed to the persistence as the ids that are off', () =>
{
  InitFeatures({});
  const written = [];
  SetFeaturePersistence((disabled) => written.push(disabled));
  SetFeatureEnabled('sandbox', false);
  SetFeatureEnabled('effects', false);
  SetFeatureEnabled('sandbox', true);
  assert.deepEqual(written, [['sandbox'], ['sandbox', 'effects'], ['effects']]);
  assert.deepEqual(DisabledFeatureIds(), ['effects']);
  SetFeaturePersistence(null);
  InitFeatures({});
});

test('the ids stored from the last session start switched off', () =>
{
  InitFeatures({ disabled: ['deploy', 'sandbox'] });
  assert.equal(ids(ResolvedFeatures()).includes('deploy'), false);
  assert.equal(ids(ResolvedFeatures()).includes('sandbox'), false);
  const known = ids(KnownFeatures());
  assert.equal(known.includes('deploy'), true, 'still known, so it can be switched on');
  InitFeatures({});
});

function openSettings(dom)
{
  const create = dom.document.createElement;
  dom.document.createElement = (tag) =>
  {
    const node = create(tag);
    if (tag === 'dialog')
    {
      node.showModal = () => { node.open = true; };
    }
    return node;
  };
  const settings = CreateAdvancedSettings({
    adapter: null,
    toast() {},
  });
  settings.open();
  return dom.document.getElementById('advanced-settings-body');
}

const boxFor = (body, id) => body.querySelector(`#advanced-feature-${id}`);

test('Settings lists every feature with a box, ticked while it is on', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({ disabled: ['effects'] });
    const body = openSettings(dom);
    for (const feature of KnownFeatures())
    {
      assert.ok(boxFor(body, feature.id), `${feature.id} has a box`);
    }
    assert.equal(boxFor(body, 'cards').checked, true);
    assert.equal(boxFor(body, 'effects').checked, false);
    InitFeatures({});
  });
});

test('ticking a box switches the feature on or off at once', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    const written = [];
    SetFeaturePersistence((disabled) => written.push(disabled));
    const body = openSettings(dom);
    const box = boxFor(body, 'sandbox');
    box.checked = false;
    box.dispatchEvent(new dom.Event('change', { bubbles: true }));
    assert.equal(ids(ResolvedFeatures()).includes('sandbox'), false);
    assert.deepEqual(written.at(-1), ['sandbox']);
    box.checked = true;
    box.dispatchEvent(new dom.Event('change', { bubbles: true }));
    assert.equal(ids(ResolvedFeatures()).includes('sandbox'), true);
    assert.deepEqual(written.at(-1), []);
    SetFeaturePersistence(null);
    InitFeatures({});
  });
});

const STORAGE_MODULE = '../tools/score-studio/studio/features/featureStorage.js';
const { InitStoredFeatures } = await import(STORAGE_MODULE);
const STORAGE_KEY = 'ashenspire:scoreStudioFeatures:v1';

function stubStorage(initial)
{
  const values = new Map(initial
    ? [[STORAGE_KEY, initial]]
    : []);
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  return values;
}

test('boot starts the registry from the stored choices and keeps new ones', () =>
{
  const values = stubStorage(JSON.stringify({ disabled: ['deploy'], enabled: [] }));
  InitStoredFeatures([]);
  assert.deepEqual(DisabledFeatureIds(), ['deploy']);
  SetFeatureEnabled('sandbox', false);
  assert.deepEqual(JSON.parse(values.get(STORAGE_KEY)), { disabled: ['deploy', 'sandbox'], enabled: [] });
  SetFeatureEnabled('deploy', true);
  assert.deepEqual(JSON.parse(values.get(STORAGE_KEY)), { disabled: ['sandbox'], enabled: [] });
  SetFeaturePersistence(null);
  InitFeatures({});
});

test('stored junk starts with every feature on', () =>
{
  for (const junk of ['{broken', '{"a":1}', '[1, null]', '"text"', '{"disabled":5}'])
  {
    stubStorage(junk);
    InitStoredFeatures([]);
    assert.deepEqual(DisabledFeatureIds(), [], junk);
  }
  SetFeaturePersistence(null);
  InitFeatures({});
});

test('a module that is off in the manifest takes its features with it', () =>
{
  stubStorage(null);
  InitStoredFeatures([{ id: 'extraModule', enabled: false }]);
  RegisterFeature({
    id: 'extra',
    hosts: ['pane'],
    module: 'extraModule',
  });
  RegisterFeature({
    id: 'plain',
    hosts: ['pane'],
  });
  assert.equal(ids(ResolvedFeatures()).includes('extra'), false);
  assert.equal(ids(ResolvedFeatures()).includes('plain'), true);
  SetFeaturePersistence(null);
  InitFeatures({});
});

test('the first version of the stored list, a bare array of ids, still reads', () =>
{
  stubStorage(JSON.stringify(['deploy']));
  InitStoredFeatures([]);
  assert.deepEqual(DisabledFeatureIds(), ['deploy']);
  SetFeaturePersistence(null);
  InitFeatures({});
});
