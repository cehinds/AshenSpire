// Switching features on and off in Settings: kept between sessions, and applied live.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { readFileSync } from 'node:fs';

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
    for (const feature of KnownFeatures().filter((entry) => !entry.hideInSettings))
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
  const stored = () => JSON.parse(values.get(STORAGE_KEY));
  assert.deepEqual(stored(), { disabled: ['deploy', 'sandbox'], enabled: [] });
  SetFeatureEnabled('deploy', true);
  assert.deepEqual(stored(), { disabled: ['sandbox'], enabled: [] });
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

const rowOf = (body, id) => boxFor(body, id)?.closest('.desktop-row');
const labelOf = (body, id) => rowOf(body, id)?.querySelector('.desktop-row-label')?.textContent;
const headings = (body) => body.querySelectorAll('.desktop-row-heading')
  .map((node) => node.textContent);

test('the Features list has a heading and three groups: panes, views, then the window', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    const body = openSettings(dom);
    const rows = body.querySelectorAll('.desktop-row, .desktop-row-heading');
    const order = rows.map((node) => node.classList.contains('desktop-row-heading')
      ? `# ${node.textContent}`
      : node.querySelector('input')?.id.replace('advanced-feature-', ''));
    const panesAt = order.indexOf('# Panes');
    const viewsAt = order.indexOf('# Properties views');
    const windowAt = order.indexOf('# Window');
    assert.deepEqual(headings(body), ['Features', 'Panes', 'Properties views', 'Window']);
    assert.ok(order.indexOf('# Features') < panesAt && panesAt < viewsAt);
    assert.deepEqual(order.slice(panesAt + 1, viewsAt), [
      'cards',
      'items',
      'effects',
      'sandbox',
      'play',
      'properties',
      'deploy',
      'history',
      'git',
    ]);
    const viewRows = order.slice(viewsAt + 1, windowAt).filter(Boolean);
    assert.deepEqual(viewRows, ['design', 'weights', 'decks', 'icons', 'rules']);
    assert.deepEqual(order.slice(windowAt + 1), ['statusBar']);
  });
});

test('the Properties view has no box, and its pane is called the Properties pane', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    const body = openSettings(dom);
    assert.equal(boxFor(body, 'propertiesView'), null);
    assert.equal(labelOf(body, 'properties'), 'Properties pane');
    const labels = KnownFeatures()
      .map((feature) => labelOf(body, feature.id))
      .filter(Boolean);
    assert.equal(new Set(labels).size, labels.length, 'no label appears twice');
  });
});

test('core features show ticked and fixed, with a reason on hover', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({ disabled: ['cards'] });
    const body = openSettings(dom);
    for (const id of ['cards', 'items', 'properties'])
    {
      assert.equal(boxFor(body, id).checked, true, id);
      assert.equal(boxFor(body, id).disabled, true, id);
      assert.match(rowOf(body, id).title, /cannot be switched off/);
    }
    assert.equal(boxFor(body, 'weights').disabled, false, 'an ordinary feature is free');
    InitFeatures({});
  });
});

test('a feature held back by one it requires is fixed, unticked and says what it needs', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({ disabled: ['weights'] });
    RegisterFeature({
      id: 'needy',
      titleKey: 'dock.panes.play',
      hosts: ['view'],
      requires: ['weights'],
    });
    const body = openSettings(dom);
    assert.equal(boxFor(body, 'needy').checked, false);
    assert.equal(boxFor(body, 'needy').disabled, true);
    assert.match(rowOf(body, 'needy').title, /Needs Weights/);
    assert.equal(boxFor(body, 'weights').disabled, false, 'the one it needs can be switched on');
    InitFeatures({});
  });
});

test('with the dock off a pane-only feature is fixed with a reason, a view one is not', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    const body = openSettings(dom);
    assert.equal(boxFor(body, 'sandbox').disabled, true);
    assert.match(rowOf(body, 'sandbox').title, /dock workspace/);
    assert.equal(boxFor(body, 'deploy').disabled, true);
    assert.equal(boxFor(body, 'play').disabled, false, 'Play is also a view');
    assert.equal(boxFor(body, 'weights').disabled, false);
    assert.equal(boxFor(body, 'statusBar').disabled, true, 'the status bar needs the dock');
    assert.match(rowOf(body, 'statusBar').title, /dock workspace/);
  });
});

test('a feature that is off in its entry shows unticked and can be ticked', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    RegisterFeature({
      id: 'quiet',
      titleKey: 'dock.panes.play',
      enabled: false,
      hosts: ['view'],
    });
    const body = openSettings(dom);
    assert.equal(boxFor(body, 'quiet').checked, false);
    boxFor(body, 'quiet').checked = true;
    boxFor(body, 'quiet').dispatchEvent(new dom.Event('change', { bubbles: true }));
    assert.equal(ids(ResolvedFeatures()).includes('quiet'), true);
    InitFeatures({});
  });
});

test('Settings has a Dock workspace box that saves the choice and reloads', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    const saved = new Map();
    let reloads = 0;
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
      storage: { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
      reload: () => { reloads += 1; },
    });
    settings.open();
    const body = dom.document.getElementById('advanced-settings-body');
    const box = body.querySelector('#advanced-dock-workspace');
    assert.ok(box, 'the box exists');
    assert.equal(box.checked, true, 'on by default');
    box.checked = false;
    box.dispatchEvent(new dom.Event('change'));
    assert.deepEqual([...saved.values()], ['off']);
    assert.equal(reloads, 1);
    box.checked = true;
    box.dispatchEvent(new dom.Event('change'));
    assert.deepEqual([...saved.values()], ['on']);
    assert.equal(reloads, 2);
  });
});

test('the settings dialog scrolls its body, keeps Close in the box, and focuses Close on open', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    const body = openSettings(dom);
    const dialog = body.parentNode.parentNode;
    const close = dialog.querySelectorAll('button').find((button) => button.textContent === 'Close');
    assert.ok(close, 'a Close button');
    assert.equal(close.hasAttribute('autofocus'), true, 'Close takes the first focus, so no field tooltip pops');
  });
  const css = readFileSync(new URL('../tools/score-studio/desktopDialogs.css', import.meta.url), 'utf8');
  assert.match(css, /#advanced-settings-body\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /desktop-panel[^{]*\{[^}]*max-height/);
});
