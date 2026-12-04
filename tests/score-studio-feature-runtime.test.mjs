// Features added and removed while the dock is on: its panes, the panels they hold, the layout,
// the Window menu lists and the Studio tab all follow the registry live.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import {
  fakeStudioPage,
  emptyStorage,
  memoryStorage,
  startWorkspace,
} from './helpers/dock-workspace-fixture.mjs';
import {
  DockHostForRole,
  OnDockModeChange,
} from '../tools/score-studio/studio/dock/dockWorkspace.js';
import {
  InitFeatures,
  KnownFeatures,
  RegisterFeature,
  SetFeatureEnabled,
  UnregisterFeature,
} from '../tools/score-studio/studio/features/featureRegistry.js';

const NOTES = {
  id: 'notes',
  titleKey: 'dock.panes.notes',
  enabled: true,
  content: { pane: '#tab-notes' },
  hosts: ['pane'],
  defaultHost: 'pane',
  family: 'document',
  tab: 'notes',
};

function addNotesPanel(dom)
{
  const panel = dom.document.createElement('section');
  panel.id = 'tab-notes';
  dom.document.getElementById('tab-cards').parentNode.append(panel);
  const button = dom.document.createElement('button');
  button.className = 'studio-tab';
  button.setAttribute('data-tab', 'notes');
  dom.document.body.append(button);
  return { panel, button };
}

const windowItems = (page) => page.windowHost.querySelectorAll('.dockws-window-item')
  .map((item) => item.getAttribute('data-dock-pane'));

// Every workspace a test starts is torn down after it, or it would still hear the next test.
const live = [];
const start = (storage) =>
{
  const started = startWorkspace(storage);
  live.push(started);
  return started;
};

function run(body)
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    try
    {
      body(dom);
    }
    finally
    {
      live.splice(0).forEach((started) => started.Teardown());
      InitFeatures({});
    }
  });
}

test('a feature registered while the dock is on gets a pane, its panel and a menu item', () =>
{
  run((dom) =>
  {
    const page = fakeStudioPage(dom);
    const { panel } = addNotesPanel(dom);
    const started = start(memoryStorage());
    assert.equal(started.panes.has('notes'), false);
    RegisterFeature(NOTES);
    const pane = started.panes.get('notes');
    assert.ok(pane);
    assert.equal(panel.parentNode, pane.Body);
    assert.equal(started.layout.ZoneOf(started.layout.FindGroup('notes').id), 'center');
    assert.ok(windowItems(page).includes('notes'));
    assert.ok(started.renderer.Root.querySelector('.dockws-tab[data-pane="notes"]'));
    assert.equal(started.registry.panes.notes.mount, '#tab-notes');
  });
});

test('a feature unregistered while the dock is on loses its pane and its panel goes home', () =>
{
  run((dom) =>
  {
    const page = fakeStudioPage(dom);
    const started = start(memoryStorage());
    const panel = dom.document.getElementById('tab-effects');
    const home = page.main;
    assert.notEqual(panel.parentNode, home);
    UnregisterFeature('effects');
    assert.equal(started.panes.has('effects'), false);
    assert.equal(panel.parentNode, home, 'the panel is back where it was');
    assert.equal(started.layout.FindGroup('effects'), null);
    assert.equal(windowItems(page).includes('effects'), false);
    assert.equal(started.renderer.Root.querySelector('.dockws-tab[data-pane="effects"]'), null);
    assert.deepEqual(started.layout.nodes.T1.children, ['cards', 'items', 'sandbox', 'play']);
  });
});

test('removing the front pane focuses its neighbour and runs that Studio tab', () =>
{
  run((dom) =>
  {
    const page = fakeStudioPage(dom);
    const started = start(memoryStorage());
    started.actions.Activate('effects');
    page.tabClicks.length = 0;
    UnregisterFeature('effects');
    assert.equal(started.layout.FindGroup('items').active, 'sandbox', 'the next tab takes focus');
    assert.deepEqual(page.tabClicks, ['sandbox']);
  });
});

test('removing the last tab of a group focuses the one before it', () =>
{
  run((dom) =>
  {
    const page = fakeStudioPage(dom);
    const started = start(memoryStorage());
    started.actions.Activate('play');
    page.tabClicks.length = 0;
    UnregisterFeature('play');
    assert.equal(started.layout.FindGroup('sandbox').active, 'sandbox');
    assert.deepEqual(page.tabClicks, ['sandbox']);
  });
});

test('the saved layout drops a removed feature and places it again when it comes back', () =>
{
  run((dom) =>
  {
    fakeStudioPage(dom);
    const storage = memoryStorage();
    const started = start(storage);
    const sandbox = KnownFeatures().find((entry) => entry.id === 'sandbox');
    UnregisterFeature('sandbox');
    const saved = JSON.parse(storage.values.get('scoreStudio.dock.layout'));
    assert.equal(JSON.stringify(saved.nodes).includes('sandbox'), false);
    assert.ok(saved.remembered.sandbox, 'its place is kept for the way back');
    RegisterFeature(sandbox);
    assert.ok(started.layout.FindGroup('sandbox'), 'placed at its home zone');
    assert.ok(started.panes.get('sandbox'));
  });
});

test('switching a feature off and on again goes the same way', () =>
{
  run((dom) =>
  {
    const page = fakeStudioPage(dom);
    const started = start(memoryStorage());
    SetFeatureEnabled('deploy', false);
    assert.equal(started.panes.has('deploy'), false);
    assert.deepEqual(started.layout.zones.left, []);
    assert.equal(windowItems(page).includes('deploy'), false);
    SetFeatureEnabled('deploy', true);
    assert.equal(started.panes.has('deploy'), true);
    assert.ok(started.layout.FindGroup('deploy'));
    assert.ok(windowItems(page).includes('deploy'));
  });
});

test('a pane with a role that goes away hands its host back to the adapters', () =>
{
  run((dom) =>
  {
    fakeStudioPage(dom);
    const started = start(memoryStorage());
    const heard = [];
    OnDockModeChange((isOn) => heard.push(isOn));
    UnregisterFeature('deploy');
    assert.equal(started.panes.has('deploy'), false);
    assert.equal(started.PaneIdForRole('deployLists'), null);
    assert.equal(DockHostForRole('deployLists'), null);
    assert.equal(heard.at(-1), true, 'the adapters are told to place their content again');
  });
});

test('the Layouts list and its star are not disturbed by a feature change', () =>
{
  run((dom) =>
  {
    const page = fakeStudioPage(dom);
    const started = start(emptyStorage());
    assert.equal(started.layoutManager.IsModified(), false);
    UnregisterFeature('effects');
    assert.equal(started.layoutManager.IsModified(), false, 'unmodified stays unmodified');
    RegisterFeature(KnownFeatures().find(() => true));
    started.actions.MovePane('cards', { kind: 'zone', zone: 'right' });
    assert.equal(started.layoutManager.IsModified(), true);
    UnregisterFeature('sandbox');
    assert.equal(started.layoutManager.IsModified(), true, 'a change of mine is not lost');
    assert.ok(page.layoutsHost.querySelectorAll('.dockws-layout-item').length >= 5);
  });
});

test('a section pane whose host feature goes away puts the section back', () =>
{
  run((dom) =>
  {
    fakeStudioPage(dom);
    const started = start(memoryStorage());
    started.actions.TearOffSection('sandbox', 'sandbox-log');
    const element = dom.document.querySelector('details[data-section="sandbox-log"]');
    UnregisterFeature('sandbox');
    assert.deepEqual(started.layout.sectionPanes, {});
    assert.equal(started.panes.has('section:sandbox:sandbox-log'), false);
    assert.notEqual(element.parentNode.dataset?.pane, 'section:sandbox:sandbox-log');
    assert.equal(element.parentNode.id, 'tab-sandbox');
  });
});

test('switching a feature off and on puts it back where it was, without taking focus', () =>
{
  run((dom) =>
  {
    fakeStudioPage(dom);
    const started = start(memoryStorage());
    started.actions.MovePane('sandbox', { kind: 'zone', zone: 'bottom', index: 0 });
    started.actions.Activate('items');
    SetFeatureEnabled('sandbox', false);
    assert.equal(started.layout.FindGroup('sandbox'), null);
    SetFeatureEnabled('sandbox', true);
    const group = started.layout.FindGroup('sandbox');
    assert.equal(started.layout.ZoneOf(group.id), 'bottom', 'not the centre, its home');
    assert.equal(started.layout.FindGroup('items').active, 'items', 'focus did not move');
    assert.deepEqual(started.layout.remembered, {});
  });
});

test('a pane that was the front tab is the front tab again, and a closed one stays closed', () =>
{
  run((dom) =>
  {
    fakeStudioPage(dom);
    const started = start(memoryStorage());
    started.actions.Activate('sandbox');
    SetFeatureEnabled('sandbox', false);
    SetFeatureEnabled('sandbox', true);
    assert.equal(started.layout.FindGroup('sandbox').active, 'sandbox');
    started.actions.Close('effects');
    SetFeatureEnabled('effects', false);
    SetFeatureEnabled('effects', true);
    assert.equal(started.layout.IsHidden('effects'), true, 'still closed');
  });
});

test('a modified layout is not marked by the remembered places', () =>
{
  run((dom) =>
  {
    fakeStudioPage(dom);
    const started = start(emptyStorage());
    SetFeatureEnabled('effects', false);
    assert.equal(started.layoutManager.IsModified(), false);
    SetFeatureEnabled('effects', true);
    assert.equal(started.layoutManager.IsModified(), false);
  });
});

test('registering a feature again with a new title updates its pane in place', () =>
{
  run((dom) =>
  {
    const page = fakeStudioPage(dom);
    const started = start(memoryStorage());
    started.actions.Activate('items');
    const pane = started.panes.get('effects');
    const panel = dom.document.getElementById('tab-effects');
    const parent = panel.parentNode;
    page.tabClicks.length = 0;
    const changed = {
      ...KnownFeatures().find((entry) => entry.id === 'effects'),
      titleKey: 'dock.panes.sandbox',
    };
    RegisterFeature(changed);
    assert.equal(started.panes.get('effects'), pane, 'the same pane, not a new one');
    assert.equal(pane.entry.titleKey, 'dock.panes.sandbox');
    assert.equal(panel.parentNode, parent, 'its panel never moved');
    assert.equal(started.layout.FindGroup('items').active, 'items', 'focus did not move');
    const order = ['cards', 'items', 'effects', 'sandbox', 'play'];
    assert.deepEqual(started.layout.nodes.T1.children, order);
    assert.deepEqual(started.layout.remembered, {});
    const tab = started.renderer.Root.querySelector('.dockws-tab[data-pane="effects"]');
    assert.equal(tab.querySelector('.dockws-tab-label').textContent, pane.Title);
  });
});

test('registering a feature again with a new panel builds a new pane in its place', () =>
{
  run((dom) =>
  {
    fakeStudioPage(dom);
    const other = dom.document.createElement('section');
    other.id = 'tab-other';
    dom.document.getElementById('tab-cards').parentNode.append(other);
    const started = start(memoryStorage());
    started.actions.Activate('items');
    const pane = started.panes.get('effects');
    const changed = {
      ...KnownFeatures().find((entry) => entry.id === 'effects'),
      content: { pane: '#tab-other' },
    };
    RegisterFeature(changed);
    assert.notEqual(started.panes.get('effects'), pane);
    assert.equal(other.parentNode, started.panes.get('effects').Body);
    assert.equal(dom.document.getElementById('tab-effects').parentNode.className, 'studio-main');
    const order = ['cards', 'items', 'effects', 'sandbox', 'play'];
    assert.deepEqual(started.layout.nodes.T1.children, order);
    assert.equal(started.layout.FindGroup('items').active, 'items');
  });
});
