// The dock workspace's pane classes, its flag decision and its renderer's DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import { ResolvePane } from '../tools/score-studio/studio/dock/dockConfig.js';
import { DockLayout } from '../tools/score-studio/studio/dock/dockLayout.js';
import {
  DockHostFor,
  InitDockWorkspace,
  RevealPane,
  ShouldUseDockWorkspace,
} from '../tools/score-studio/studio/dock/dockWorkspace.js';
import { DockRenderer } from '../tools/score-studio/studio/dock/dockRenderer.js';
import {
  CreatePane,
  DocumentPane,
  InspectorPane,
  PANE_CLASSES,
  StudioPane,
  ToolPane,
} from '../tools/score-studio/studio/dock/studioPane.js';

const DOCK_DIR = '../tools/score-studio/studio/dock/';
const REGISTRY = JSON.parse(
  readFileSync(new URL(`${DOCK_DIR}dockPanes.json`, import.meta.url), 'utf8'),
);
const echo = (key) => key;
const resolve = (paneId) => ResolvePane(REGISTRY, paneId);

test('the family class string picks the pane class, and a family with none is a StudioPane', () =>
{
  withKitDom(() =>
  {
    const names = Object.keys(PANE_CLASSES).sort();
    assert.deepEqual(names, ['DocumentPane', 'InspectorPane', 'ToolPane']);
    assert.ok(CreatePane(resolve('cards'), { text: echo }) instanceof DocumentPane);
    assert.ok(CreatePane(resolve('deploy'), { text: echo }) instanceof ToolPane);
    assert.ok(CreatePane(resolve('properties'), { text: echo }) instanceof InspectorPane);
    const plain = CreatePane({ id: 'x', family: 'pane', titleKey: 'x.title' }, { text: echo });
    assert.equal(plain.constructor, StudioPane);
  });
});

test('title bar buttons follow the family flags; documents have no title bar', () =>
{
  withKitDom(() =>
  {
    const documentPane = CreatePane(resolve('cards'), { text: echo });
    assert.equal(documentPane.Head, null);
    const tool = CreatePane(resolve('deploy'), { text: echo });
    const toolActions = tool.Head.querySelectorAll('button')
      .map((b) => b.getAttribute('data-action'));
    assert.deepEqual(toolActions, ['pin', 'fold', 'close']);
    const inspector = CreatePane(resolve('properties'), { text: echo });
    const inspectorActions = inspector.Head.querySelectorAll('button')
      .map((b) => b.getAttribute('data-action'));
    assert.deepEqual(inspectorActions, ['pin', 'fold']);
    assert.equal(inspector.Title, 'dock.panes.properties');
  });
});

test('title bar buttons call the actions, and fold toggles the folded class', () =>
{
  withKitDom(() =>
  {
    const calls = [];
    const pane = CreatePane(resolve('deploy'), {
      text: echo,
      actions: {
        onPin: (id) => calls.push(['pin', id]),
        onClose: (id) => calls.push(['close', id]),
      },
    });
    const button = (action) => pane.Head.querySelector(`[data-action="${action}"]`);
    button('pin').click();
    button('close').click();
    assert.deepEqual(calls, [['pin', 'deploy'], ['close', 'deploy']]);
    button('fold').click();
    assert.equal(pane.isFolded, true);
    assert.equal(pane.Element.classList.contains('is-folded'), true);
    button('fold').click();
    assert.equal(pane.isFolded, false);
  });
});

test('Mount moves a node into the body once, and activation calls the hooks', () =>
{
  withKitDom((dom) =>
  {
    const hooks = [];
    class Spy extends ToolPane
    {
      OnActivate() { hooks.push('activate'); }
      OnShow() { hooks.push('show'); }
    }
    const pane = new Spy(resolve('deploy'), { text: echo });
    const node = dom.document.createElement('section');
    pane.Mount(node);
    pane.Mount(node);
    assert.equal(pane.Body.children.length, 1);
    assert.equal(node.parentNode, pane.Body);
    pane.SetActive(true);
    pane.SetActive(true);
    pane.SetShown(true);
    pane.SetShown(true);
    assert.deepEqual(hooks, ['activate', 'show']);
  });
});

const LAYOUTS = JSON.parse(
  readFileSync(new URL(`${DOCK_DIR}dockLayouts.json`, import.meta.url), 'utf8'),
);

function buildWorkspace(dom, layoutName = 'Default')
{
  const layout = DockLayout.FromConfig(LAYOUTS, layoutName, REGISTRY);
  const panes = new Map();
  const mounted = {};
  for (const paneId of Object.keys(REGISTRY.panes))
  {
    const pane = CreatePane(resolve(paneId), { text: echo });
    const node = dom.document.createElement('section');
    node.id = `mount-${paneId}`;
    pane.Mount(node);
    panes.set(paneId, pane);
    mounted[paneId] = node;
  }
  const activated = [];
  const renderer = new DockRenderer({
    layout,
    panes,
    text: echo,
    handlers: { onActivatePane: (id) => activated.push(id) },
  });
  dom.document.body.append(renderer.Root);
  renderer.Render();
  return { layout, panes, mounted, renderer, activated };
}

const zoneOf = (renderer, zone) => renderer.Root.querySelector(`[data-zone="${zone}"]`);

test('the renderer draws the zones, a tab strip for the centre and the active body', () =>
{
  withKitDom((dom) =>
  {
    const { renderer, panes } = buildWorkspace(dom);
    const center = zoneOf(renderer, 'center');
    const tabs = center.querySelectorAll('.dockws-tab').map((tab) => tab.getAttribute('data-pane'));
    assert.deepEqual(tabs, ['cards', 'items', 'effects', 'sandbox', 'play']);
    assert.equal(panes.get('cards').Element.classList.contains('is-active'), true);
    assert.equal(panes.get('items').Element.classList.contains('is-active'), false);
    const strip = center.querySelector('.dockws-tabs');
    assert.equal(strip.classList.contains('dockws-hidden'), false);
    assert.equal(zoneOf(renderer, 'right').classList.contains('dockws-hidden'), false);
    assert.equal(zoneOf(renderer, 'bottom').classList.contains('dockws-hidden'), true);
    assert.equal(zoneOf(renderer, 'bottom').classList.contains('is-autohide'), true);
  });
});

test('a single tool pane shows its title bar and no tab strip', () =>
{
  withKitDom((dom) =>
  {
    const { renderer } = buildWorkspace(dom);
    const left = zoneOf(renderer, 'left');
    assert.equal(left.querySelector('.dockws-tabs').classList.contains('dockws-hidden'), true);
    assert.ok(left.querySelector('.dockws-pane-head'));
  });
});

test('two renders leave every mounted node and pane element where it is', () =>
{
  withKitDom((dom) =>
  {
    const { renderer, mounted, panes } = buildWorkspace(dom);
    const parents = Object.fromEntries(
      Object.entries(mounted).map(([id, node]) => [id, node.parentNode]),
    );
    const paneParents = [...panes.values()].map((pane) => pane.Element.parentNode);
    renderer.Render();
    renderer.Render();
    for (const [id, node] of Object.entries(mounted))
    {
      assert.equal(node.parentNode, parents[id]);
      assert.equal(node.parentNode, panes.get(id).Body);
    }
    assert.deepEqual([...panes.values()].map((pane) => pane.Element.parentNode), paneParents);
  });
});

test('a move re-renders into a split with splitters, keeping the same pane element', () =>
{
  withKitDom((dom) =>
  {
    const { layout, renderer, panes } = buildWorkspace(dom);
    const element = panes.get('items').Element;
    layout.Move('items', { kind: 'split', node: 'T1', side: 'right' });
    renderer.Render();
    const center = zoneOf(renderer, 'center');
    const split = center.querySelector('.dockws-split');
    assert.ok(split);
    assert.equal(split.querySelectorAll('.dockws-splitter').length, 1);
    assert.equal(panes.get('items').Element, element);
    assert.equal(split.contains(element), true);
  });
});

test('a hidden pane is parked in the page, and an auto hide zone gets an edge strip', () =>
{
  withKitDom((dom) =>
  {
    const { layout, renderer, panes } = buildWorkspace(dom);
    layout.Hide('deploy');
    renderer.Render();
    assert.equal(panes.get('deploy').Element.parentNode, renderer.parking);
    layout.Show('deploy');
    layout.SetAutoHide('left', true);
    renderer.Render();
    const edge = renderer.Root.querySelector('.dockws-edge-left');
    assert.equal(edge.classList.contains('dockws-hidden'), false);
    assert.deepEqual(
      edge.querySelectorAll('.dockws-edge-tab').map((tab) => tab.getAttribute('data-pane')),
      ['deploy'],
    );
    assert.equal(zoneOf(renderer, 'left').classList.contains('is-autohide'), true);
    assert.ok(panes.get('deploy').Element.isConnected, 'the pane stays in the page');
  });
});

test('clicking a tab reports the pane to activate', () =>
{
  withKitDom((dom) =>
  {
    const { renderer, activated } = buildWorkspace(dom);
    renderer.Root.querySelector('.dockws-tab[data-pane="items"]').click();
    assert.deepEqual(activated, ['items']);
  });
});

const WORKSPACE_CONFIG = JSON.parse(
  readFileSync(new URL(`${DOCK_DIR}dockWorkspace.json`, import.meta.url), 'utf8'),
);
const WIDE = 1280;
const startWorkspace = (storage) => InitDockWorkspace({
  search: '?workspace=dock',
  width: WIDE,
  storage,
  text: echo,
});
const NARROW = 600;

test('the flag decision: query flag or JSON, and only on a wide window', () =>
{
  const off = { ...WORKSPACE_CONFIG, enabled: false };
  const on = { ...WORKSPACE_CONFIG, enabled: true };
  const decide = (search, width, config) => ShouldUseDockWorkspace({ search, width, config });
  assert.equal(decide('', WIDE, off), false);
  assert.equal(decide('?workspace=dock', WIDE, off), true);
  assert.equal(decide('?x=1&workspace=dock', WIDE, off), true);
  assert.equal(decide('?workspace=other', WIDE, off), false);
  assert.equal(decide('', WIDE, on), true);
  assert.equal(decide('?workspace=dock', NARROW, off), false);
  assert.equal(decide('', NARROW, on), false);
  assert.equal(decide('?workspace=dock', WORKSPACE_CONFIG.minWidthPx, off), true);
  assert.equal(WORKSPACE_CONFIG.enabled, false, 'the flag ships off');
});

function fakeStudioPage(dom)
{
  const body = dom.document.body;
  const main = dom.document.createElement('main');
  main.className = 'studio-main';
  body.append(main);
  const tabClicks = [];
  for (const [paneId, entry] of Object.entries(REGISTRY.panes))
  {
    if (entry.tab)
    {
      const panel = dom.document.createElement('section');
      panel.id = entry.mount.slice(1);
      main.append(panel);
      const button = dom.document.createElement('button');
      button.className = 'studio-tab';
      button.setAttribute('data-tab', entry.tab);
      button.addEventListener('click', () => tabClicks.push(entry.tab));
      body.append(button);
    }
  }
  return { main, tabClicks };
}

function memoryStorage()
{
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    values,
  };
}

test('InitDockWorkspace returns null when the flag is off and leaves the page alone', () =>
{
  withKitDom((dom) =>
  {
    const { main } = fakeStudioPage(dom);
    const before = main.children.length;
    assert.equal(InitDockWorkspace({ search: '', width: WIDE, text: echo }), null);
    assert.equal(main.children.length, before);
    assert.equal(dom.document.body.classList.contains('dock-workspace-on'), false);
    assert.equal(DockHostFor('properties'), null);
    assert.equal(RevealPane('properties'), false);
  });
});

test('InitDockWorkspace mounts the panels in panes, saves the layout and hosts later parts', () =>
{
  withKitDom((dom) =>
  {
    const { main } = fakeStudioPage(dom);
    const storage = memoryStorage();
    const panel = dom.document.getElementById('tab-sandbox');
    const started = InitDockWorkspace({
      search: '?workspace=dock',
      width: WIDE,
      storage,
      text: echo,
    });
    assert.ok(started);
    assert.equal(dom.document.body.classList.contains('dock-workspace-on'), true);
    assert.equal(panel.parentNode, started.panes.get('sandbox').Body);
    assert.ok(main.querySelector('.dockws-root'));
    assert.equal(DockHostFor('properties'), started.panes.get('properties').Body);
    assert.equal(DockHostFor('nothing'), null);
    const saved = JSON.parse(storage.values.get(WORKSPACE_CONFIG.storageKey));
    assert.equal(saved.version, WORKSPACE_CONFIG.version);
    assert.deepEqual(saved.nodes.T1.children, ['cards', 'items', 'effects', 'sandbox', 'play']);
  });
});

test('a tab click activates the pane and presses the Studio tab button', () =>
{
  withKitDom((dom) =>
  {
    const { tabClicks } = fakeStudioPage(dom);
    const storage = memoryStorage();
    const started = InitDockWorkspace({
      search: '?workspace=dock',
      width: WIDE,
      storage,
      text: echo,
    });
    started.renderer.Root.querySelector('.dockws-tab[data-pane="effects"]').click();
    assert.deepEqual(tabClicks, ['effects']);
    assert.equal(started.layout.FindGroup('effects').active, 'effects');
    assert.equal(started.panes.get('effects').Element.classList.contains('is-active'), true);
    const saved = JSON.parse(storage.values.get(WORKSPACE_CONFIG.storageKey));
    assert.equal(saved.nodes.T1.active, 'effects');
  });
});

test('a saved layout is reloaded, and a stale or broken one falls back to Default', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const storage = memoryStorage();
    const first = startWorkspace(storage);
    first.layout.Move('play', { kind: 'zone', zone: 'bottom', index: 0 });
    first.renderer.Render();
    storage.setItem(WORKSPACE_CONFIG.storageKey, JSON.stringify(first.layout.ToJSON()));
    const second = startWorkspace(storage);
    assert.equal(second.layout.ZoneOf(second.layout.FindGroup('play').id), 'bottom');
    storage.setItem(WORKSPACE_CONFIG.storageKey, '{broken');
    const third = startWorkspace(storage);
    assert.equal(third.layout.ZoneOf(third.layout.FindGroup('play').id), 'center');
    storage.setItem(WORKSPACE_CONFIG.storageKey, JSON.stringify({ version: 999 }));
    const fourth = startWorkspace(storage);
    assert.equal(fourth.layout.ZoneOf(fourth.layout.FindGroup('play').id), 'center');
  });
});

test('RevealPane shows a closed pane, leaves auto hide and activates it', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = InitDockWorkspace({
      search: '?workspace=dock',
      width: WIDE,
      storage: memoryStorage(),
      text: echo,
    });
    started.layout.Hide('deploy');
    started.layout.SetAutoHide('left', true);
    started.renderer.Render();
    assert.equal(RevealPane('deploy'), true);
    assert.equal(started.layout.IsHidden('deploy'), false);
    assert.equal(started.layout.autoHide.left, false);
    assert.equal(started.panes.get('deploy').isShown, true);
  });
});
