// The Score Studio dock workspace: config inheritance and the layout model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ResolveExtends,
  ResolvePane,
} from '../tools/score-studio/studio/dock/dockConfig.js';
import { REGISTRY } from './helpers/dock-registry.mjs';
import { DockLayout } from '../tools/score-studio/studio/dock/dockLayout.js';

const DOCK_DIR = '../tools/score-studio/studio/dock/';
const readDockJson = (name) => JSON.parse(
  readFileSync(new URL(`${DOCK_DIR}${name}`, import.meta.url), 'utf8'),
);
const LAYOUTS = readDockJson('dockLayouts.json');
const CENTER_PANES = ['cards', 'items', 'effects', 'sandbox', 'play'];
const SUM_TOLERANCE = 1e-9;

const BASE_ENTRIES = {
  base: {
    $note: 'dropped',
    size: 1,
    list: ['a', 'b'],
    nested: { keep: true, change: 'base' },
  },
  child: {
    extends: 'base',
    list: ['c'],
    nested: { change: 'child' },
  },
  grandchild: {
    extends: 'child',
    size: 3,
  },
};

test('ResolveExtends merges the chain base first and drops extends and $note', () =>
{
  assert.deepEqual(ResolveExtends(BASE_ENTRIES, 'grandchild'), {
    size: 3,
    list: ['c'],
    nested: { keep: true, change: 'child' },
  });
  assert.deepEqual(ResolveExtends(BASE_ENTRIES, 'base').list, ['a', 'b']);
});

test('ResolveExtends returns copies, never the config objects', () =>
{
  const resolved = ResolveExtends(BASE_ENTRIES, 'child');
  resolved.nested.keep = false;
  resolved.list.push('z');
  assert.equal(BASE_ENTRIES.base.nested.keep, true);
  assert.deepEqual(BASE_ENTRIES.child.list, ['c']);
});

test('ResolveExtends throws on an unknown base and on a cycle', () =>
{
  const dangling = { a: { extends: 'missing' } };
  assert.throws(() => ResolveExtends(dangling, 'a'), /unknown entry "missing"/);
  assert.throws(() => ResolveExtends(BASE_ENTRIES, 'nope'), /unknown entry "nope"/);
  const cycle = {
    first: { extends: 'second' },
    second: { extends: 'first' },
  };
  assert.throws(() => ResolveExtends(cycle, 'first'), /cycle/);
  assert.throws(() => ResolveExtends({ self: { extends: 'self' } }, 'self'), /cycle/);
});

test('ResolvePane merges the family chain, then the pane, and adds the id', () =>
{
  const registry = {
    families: {
      pane: { foldable: true, closable: true },
      tool: { extends: 'pane', home: 'right' },
      inspector: { extends: 'tool', closable: false },
    },
    panes: {
      look: { family: 'inspector', titleKey: 'look.title', home: 'left' },
      plain: { family: 'pane' },
    },
  };
  assert.deepEqual(ResolvePane(registry, 'look'), {
    foldable: true,
    closable: false,
    home: 'left',
    family: 'inspector',
    titleKey: 'look.title',
    id: 'look',
  });
  assert.equal(ResolvePane(registry, 'plain').id, 'plain');
  assert.throws(() => ResolvePane(registry, 'ghost'), /unknown pane "ghost"/);
});

// The model tests below were written against the arrangement the dock used to start with (Deploy
// left, Properties right); the Default now stacks Properties over Deploy on the right.
const LEGACY_LAYOUT = JSON.parse(
  readFileSync(new URL('./fixtures/dock-legacy-layout.json', import.meta.url), 'utf8'),
);
const defaultLayout = () => DockLayout.FromJSON(structuredClone(LEGACY_LAYOUT), REGISTRY);
const builtInDefault = () => DockLayout.FromConfig(LAYOUTS, 'Default', REGISTRY);
const groupIdOf = (layout, paneId) => layout.FindGroup(paneId)?.id;

function allPanes(layout)
{
  return Object.values(layout.ToJSON().nodes)
    .filter((node) => node.kind === 'tabs')
    .flatMap((node) => node.children);
}

function assertSplitSizesSumToOne(layout)
{
  for (const node of Object.values(layout.ToJSON().nodes))
  {
    if (node.kind !== 'split')
    {
      continue;
    }
    const total = node.sizes.reduce((sum, size) => sum + size, 0);
    assert.ok(Math.abs(total - 1) < SUM_TOLERANCE, `sizes ${node.sizes} sum to ${total}`);
    assert.equal(node.sizes.length, node.children.length);
  }
}

test('Default layout holds every registry pane once, in the mockup arrangement', () =>
{
  const layout = builtInDefault();
  const json = layout.ToJSON();
  assert.deepEqual(allPanes(layout).sort(), Object.keys(REGISTRY.panes).filter((id) => id !== 'items').sort());
  assert.equal(json.zones.center, 'T1');
  assert.deepEqual(json.nodes.T1.children, ['cards'], 'the gallery alone in the centre');
  assert.deepEqual(json.zones.left, []);
  assert.equal(json.zones.right.length, 1);
  const stack = json.nodes[json.zones.right[0]];
  assert.equal(stack.kind, 'split');
  assert.equal(stack.direction, 'column', 'Properties over Deploy & Lists');
  assert.deepEqual(stack.children.map((id) => json.nodes[id].children), [['properties'], ['deploy']]);
  assert.deepEqual(json.zones.bottom, ['T4']);
  assert.deepEqual(json.nodes.T4.children, ['effects', 'sandbox', 'play']);
  assert.deepEqual(json.autoHide, { left: false, right: false, bottom: true });
  assert.deepEqual(Object.keys(json.hidden), ['items'], 'Items is closed, reopenable from Window');
  assert.equal(json.zoneSizes.right, 400);
});

test('Wide gallery turns every auto hide on and Card editing hides Deploy', () =>
{
  const wide = DockLayout.FromConfig(LAYOUTS, 'Wide gallery', REGISTRY);
  assert.deepEqual(wide.ToJSON().autoHide, { left: true, right: true, bottom: true });
  const editing = DockLayout.FromConfig(LAYOUTS, 'Card editing', REGISTRY);
  const json = editing.ToJSON();
  assert.deepEqual(json.zones.left, []);
  assert.equal(editing.IsHidden('deploy'), true);
  assert.deepEqual(json.hidden.deploy, { zone: 'right', node: 'T2', index: 0 });
  assert.throws(() => DockLayout.FromConfig(LAYOUTS, 'Nope', REGISTRY), /unknown entry/);
});

test('FromConfig open shows and activates a pane', () =>
{
  const config = {
    layouts: {
      ...LAYOUTS.layouts,
      Reopen: { extends: 'Card editing', open: ['deploy', 'sandbox'] },
    },
  };
  const layout = DockLayout.FromConfig(config, 'Reopen', REGISTRY);
  assert.equal(layout.IsHidden('deploy'), false);
  assert.equal(layout.FindGroup('deploy').active, 'deploy');
  assert.equal(layout.FindGroup('sandbox').active, 'sandbox');
});

test('Move to a zone: a new group at the index, or the zone\'s group without one', () =>
{
  const layout = defaultLayout();
  assert.equal(layout.Move('sandbox', { kind: 'zone', zone: 'bottom', index: 0 }), true);
  const json = layout.ToJSON();
  assert.equal(json.zones.bottom.length, 1);
  assert.deepEqual(json.nodes[json.zones.bottom[0]].children, ['sandbox']);
  assert.equal(json.nodes.T1.children.includes('sandbox'), false);
  layout.Move('play', { kind: 'zone', zone: 'right' });
  assert.equal(groupIdOf(layout, 'play'), 'T3');
  layout.Move('deploy', { kind: 'zone', zone: 'center' });
  assert.equal(groupIdOf(layout, 'deploy'), 'T1');
  assert.deepEqual(layout.ToJSON().zones.left, []);
  assert.throws(() => layout.Move('sandbox', { kind: 'zone', zone: 'nowhere' }), /side zone/);
  assert.ok(layout.FindGroup('sandbox'), 'a refused move keeps the pane');
});

test('Move to a tab group adds the pane as the active tab', () =>
{
  const layout = defaultLayout();
  layout.Move('deploy', { kind: 'tab', node: 'T3' });
  const group = layout.FindGroup('deploy');
  assert.equal(group.id, 'T3');
  assert.equal(group.active, 'deploy');
  assert.equal(layout.ToJSON().zones.left.length, 0);
  assert.throws(() => layout.Move('sandbox', { kind: 'tab', node: 'S9' }), /not a tab group/);
});

test('Move to a split creates a split of the right direction and shares the slot', () =>
{
  const layout = defaultLayout();
  layout.Move('effects', { kind: 'split', node: 'T1', side: 'right' });
  let json = layout.ToJSON();
  const rowId = json.zones.center;
  assert.equal(json.nodes[rowId].kind, 'split');
  assert.equal(json.nodes[rowId].direction, 'row');
  assert.deepEqual(json.nodes[rowId].children[0], 'T1');
  assert.deepEqual(json.nodes[rowId].sizes, [0.5, 0.5]);
  layout.Move('sandbox', { kind: 'split', node: 'T1', side: 'left' });
  json = layout.ToJSON();
  assert.equal(json.zones.center, rowId);
  assert.equal(json.nodes[rowId].children.length, 3);
  assert.equal(json.nodes[rowId].children[1], 'T1');
  assert.deepEqual(json.nodes[rowId].sizes, [0.25, 0.25, 0.5]);
  layout.Move('play', { kind: 'split', node: 'T1', side: 'bottom' });
  json = layout.ToJSON();
  const columnId = json.nodes[rowId].children[1];
  assert.equal(json.nodes[columnId].direction, 'column');
  assert.deepEqual(json.nodes[columnId].children[0], 'T1');
  assertSplitSizesSumToOne(layout);
  const badSide = { kind: 'split', node: 'T1', side: 'up' };
  assert.throws(() => layout.Move('sandbox', badSide), /bad split/);
});

test('Move to a float keeps the pane in its own group, and moves a lone float', () =>
{
  const layout = defaultLayout();
  layout.Move('sandbox', { kind: 'float', rect: { left: 10, top: 20 } });
  const json = layout.ToJSON();
  const floatId = layout.FindGroup('sandbox').id;
  assert.deepEqual(json.floats[floatId], { left: 10, top: 20, width: 420, height: 320 });
  assert.equal(layout.ZoneOf(floatId), 'float');
  assert.equal(layout.Move('sandbox', { kind: 'float', rect: { left: 99 } }), true);
  assert.equal(layout.ToJSON().floats[floatId].left, 99);
  assert.equal(layout.FindGroup('sandbox').id, floatId);
});

test('Moving a pane into its own group, or a lone pane onto its own group, is a no-op', () =>
{
  const layout = defaultLayout();
  const before = layout.ToJSON();
  assert.equal(layout.Move('cards', { kind: 'tab', node: 'T1' }), false);
  assert.equal(layout.Move('deploy', { kind: 'split', node: 'T2', side: 'left' }), false);
  assert.equal(layout.Move('deploy', { kind: 'zone', zone: 'left', index: 0 }), false);
  assert.equal(layout.Move('deploy', { kind: 'zone', zone: 'left', index: 1 }), false);
  assert.equal(layout.Move('cards', { kind: 'zone', zone: 'center' }), false);
  assert.deepEqual(layout.ToJSON(), before);
});

test('Hide then Show returns the pane to the same group', () =>
{
  const layout = defaultLayout();
  assert.equal(layout.Hide('sandbox'), true);
  assert.equal(layout.FindGroup('sandbox'), null);
  assert.deepEqual(layout.ToJSON().hidden.sandbox, { zone: 'center', node: 'T1', index: 3 });
  assert.equal(layout.Hide('sandbox'), false);
  assert.equal(layout.Show('sandbox'), true);
  assert.equal(groupIdOf(layout, 'sandbox'), 'T1');
  assert.equal(layout.FindGroup('sandbox').active, 'sandbox');
  assert.equal(layout.Show('sandbox'), false);
  assert.deepEqual(layout.ToJSON().hidden, {});
});

test('Show goes to the pane\'s home zone when its group is gone', () =>
{
  const layout = defaultLayout();
  layout.Hide('deploy');
  assert.deepEqual(layout.ToJSON().zones.left, []);
  layout.Show('deploy');
  const json = layout.ToJSON();
  assert.equal(json.zones.left.length, 1);
  assert.notEqual(json.zones.left[0], 'T2');
  assert.deepEqual(json.nodes[json.zones.left[0]].children, ['deploy']);
  layout.Hide('properties');
  assert.deepEqual(layout.ToJSON().zones.right, []);
  layout.Show('properties');
  assert.equal(layout.ZoneOf(groupIdOf(layout, 'properties')), 'right');
});

test('Hide, Move and reload never reuse the id a hidden pane remembers', () =>
{
  const layout = defaultLayout();
  layout.Hide('deploy');
  const reloaded = DockLayout.FromJSON(layout.ToJSON(), REGISTRY);
  reloaded.Move('sandbox', { kind: 'zone', zone: 'bottom', index: 0 });
  assert.notEqual(groupIdOf(reloaded, 'sandbox'), 'T2');
});

test('Activate, SetAutoHide, Resize and SetZoneSize change their one setting', () =>
{
  const layout = defaultLayout();
  assert.equal(layout.Activate('items'), true);
  assert.equal(layout.FindGroup('items').active, 'items');
  assert.equal(layout.Activate('ghost'), false);
  layout.SetAutoHide('left', true);
  assert.equal(layout.ToJSON().autoHide.left, true);
  assert.throws(() => layout.SetAutoHide('center', true), /side zone/);
  assert.equal(layout.SetZoneSize('left', 10), 160);
  assert.equal(layout.SetZoneSize('left', 9999), 520);
  assert.equal(layout.SetZoneSize('right', 500), 500);
  layout.Move('effects', { kind: 'split', node: 'T1', side: 'right' });
  const splitId = layout.ToJSON().zones.center;
  layout.Resize(splitId, [3, 1]);
  assert.deepEqual(layout.ToJSON().nodes[splitId].sizes, [0.75, 0.25]);
  assert.throws(() => layout.Resize(splitId, [1]), /bad sizes/);
  assert.throws(() => layout.Resize('T1', [1]), /not a split/);
});

test('Normalize collapses one-child splits and removes empty groups', () =>
{
  const layout = defaultLayout();
  layout.Move('effects', { kind: 'split', node: 'T1', side: 'right' });
  layout.Move('effects', { kind: 'tab', node: 'T1' });
  let json = layout.ToJSON();
  assert.equal(json.zones.center, 'T1');
  assert.equal(Object.values(json.nodes).filter((node) => node.kind === 'split').length, 0);
  layout.Move('cards', { kind: 'float', rect: {} });
  layout.Hide('items');
  const state = layout.ToJSON();
  state.nodes.S9 = { kind: 'split', direction: 'row', children: ['T2'], sizes: [1] };
  state.nodes.T9 = { kind: 'tabs', children: [], active: null };
  state.zones.left = ['S9'];
  state.zones.bottom = ['T9'];
  json = DockLayout.FromJSON(state, REGISTRY).ToJSON();
  assert.deepEqual(json.zones.left, ['T2']);
  assert.deepEqual(json.zones.bottom, []);
  assert.equal(json.nodes.S9, undefined);
  assert.equal(json.nodes.T9, undefined);
});

test('A tab group keeps its single pane in a zone, and its active tab stays valid', () =>
{
  const layout = defaultLayout();
  layout.Move('cards', { kind: 'zone', zone: 'bottom', index: 0 });
  assert.equal(layout.FindGroup('cards').children.length, 1);
  assert.equal(layout.ToJSON().zones.bottom.length, 1);
  const state = layout.ToJSON();
  state.nodes.T1.active = 'gone';
  const json = DockLayout.FromJSON(state, REGISTRY).ToJSON();
  assert.equal(json.nodes.T1.active, 'items');
});

test('ToJSON and FromJSON round-trip every built-in layout and a busy one', () =>
{
  for (const name of Object.keys(LAYOUTS.layouts))
  {
    const json = DockLayout.FromConfig(LAYOUTS, name, REGISTRY).ToJSON();
    assert.deepEqual(DockLayout.FromJSON(json, REGISTRY).ToJSON(), json, name);
  }
  const layout = defaultLayout();
  layout.Move('effects', { kind: 'split', node: 'T1', side: 'right' });
  layout.Move('sandbox', { kind: 'split', node: 'T1', side: 'bottom' });
  layout.Move('play', { kind: 'float', rect: { left: 5 } });
  layout.Hide('items');
  const json = layout.ToJSON();
  assert.deepEqual(DockLayout.FromJSON(json, REGISTRY).ToJSON(), json);
  json.zones.bottom.push('nothing');
  assert.notDeepEqual(layout.ToJSON(), json, 'ToJSON returns a copy');
});

test('FromJSON adds a newly registered pane to its home and drops an unknown one', () =>
{
  const json = defaultLayout().ToJSON();
  json.nodes.T1.children.push('ghost');
  json.nodes.T1.children = json.nodes.T1.children.filter((id) => id !== 'play');
  json.hidden.ghost = { zone: 'center', node: 'T1' };
  const grown = {
    ...REGISTRY,
    panes: {
      ...REGISTRY.panes,
      terminal: {
        family: 'tool',
        titleKey: 'dock.panes.terminal',
        mount: '#terminal',
        home: 'bottom',
      },
    },
  };
  const layout = DockLayout.FromJSON(json, grown);
  assert.equal(layout.FindGroup('ghost'), null);
  assert.equal(layout.IsHidden('ghost'), false);
  assert.equal(layout.ZoneOf(groupIdOf(layout, 'terminal')), 'bottom');
  assert.equal(groupIdOf(layout, 'play'), 'T1');
  assert.deepEqual(allPanes(layout).sort(), Object.keys(grown.panes).sort());
});

test('Split sizes always sum to 1 across a run of moves', () =>
{
  const layout = defaultLayout();
  const sides = ['left', 'right', 'top', 'bottom'];
  const panes = ['effects', 'sandbox', 'play', 'items'];
  panes.forEach((paneId, step) =>
  {
    const targetNode = layout.FindGroup('cards').id;
    layout.Move(paneId, { kind: 'split', node: targetNode, side: sides[step % sides.length] });
    assertSplitSizesSumToOne(layout);
  });
  layout.Move('effects', { kind: 'tab', node: layout.FindGroup('cards').id });
  layout.Hide('sandbox');
  assertSplitSizesSumToOne(layout);
  assert.deepEqual(allPanes(layout).sort(), Object.keys(REGISTRY.panes).filter(
    (paneId) => paneId !== 'sandbox',
  ).sort());
});

const SIZE_PLACES = 3;

function assertWholeLayout(layout)
{
  assert.deepEqual(allPanes(layout).sort(), Object.keys(REGISTRY.panes).sort());
  assertSplitSizesSumToOne(layout);
  layout.Hide('cards');
  layout.Show('cards');
  layout.Move('items', { kind: 'split', node: layout.FindGroup('cards').id, side: 'right' });
  assert.deepEqual(DockLayout.FromJSON(layout.ToJSON(), REGISTRY).ToJSON(), layout.ToJSON());
}

test('FromJSON cuts cycles and self-references, then places the lost panes at home', () =>
{
  const state = defaultLayout().ToJSON();
  state.nodes.S9 = { kind: 'split', direction: 'row', children: ['S9', 'T1'] };
  state.zones.center = 'S9';
  const layout = DockLayout.FromJSON(state, REGISTRY);
  assert.equal(layout.ToJSON().zones.center, 'T1');
  assertWholeLayout(layout);
  const loop = defaultLayout().ToJSON();
  loop.nodes.S1 = { kind: 'split', direction: 'row', children: ['S2', 'T1'] };
  loop.nodes.S2 = { kind: 'split', direction: 'column', children: ['S1', 'T3'] };
  loop.zones.center = 'S1';
  loop.zones.right = [];
  assertWholeLayout(DockLayout.FromJSON(loop, REGISTRY));
});

test('FromJSON keeps one place for a node listed twice', () =>
{
  const state = defaultLayout().ToJSON();
  state.zones.left = ['T2', 'T3'];
  state.floats = { T3: { left: 1 }, T2: { left: 2 } };
  const layout = DockLayout.FromJSON(state, REGISTRY);
  const json = layout.ToJSON();
  assert.deepEqual(json.zones.left, ['T2', 'T3']);
  assert.deepEqual(json.zones.right, []);
  assert.deepEqual(json.floats, {});
  assert.equal(layout.ZoneOf('T3'), 'left');
  assertWholeLayout(layout);
});

test('FromJSON survives a corrupt save without throwing or hanging', () =>
{
  const corrupt = [
    null,
    'text',
    [],
    { nodes: 'x', zones: 5, floats: [], hidden: 'h', zoneSizes: 7 },
    { nodes: { T1: { kind: 'tabs' }, T2: { kind: 'bogus' }, T3: 4 }, zones: { center: 'T1' } },
    { nodes: { T1: { kind: 'tabs', children: 'cards' } }, zones: { center: ['T1'] } },
    { nodes: { S1: { kind: 'split', children: ['S1'], direction: 'up' } }, zones: { left: 'S1' } },
    { hidden: { cards: 'gone', ghost: {} } },
  ];
  for (const state of corrupt)
  {
    assertWholeLayout(DockLayout.FromJSON(state, REGISTRY));
  }
});

test('FromJSON keeps the saved sizes of the children it keeps', () =>
{
  const state = defaultLayout().ToJSON();
  state.nodes.S1 = {
    kind: 'split',
    direction: 'row',
    children: ['T1', 'T9', 'T3'],
    sizes: [0.7, 0.1, 0.2],
  };
  state.zones.center = 'S1';
  state.zones.right = [];
  const sizes = DockLayout.FromJSON(state, REGISTRY).ToJSON().nodes.S1.sizes;
  assert.equal(sizes.length, 2);
  assert.equal(sizes[0].toFixed(SIZE_PLACES), '0.778');
  assert.equal(sizes[1].toFixed(SIZE_PLACES), '0.222');
});

test('Show goes back to the zone the pane was hidden from when its group is gone', () =>
{
  const layout = defaultLayout();
  layout.Move('deploy', { kind: 'zone', zone: 'bottom', index: 0 });
  layout.Hide('deploy');
  assert.equal(layout.ToJSON().hidden.deploy.zone, 'bottom');
  layout.Show('deploy');
  assert.equal(layout.ZoneOf(groupIdOf(layout, 'deploy')), 'bottom');
  layout.Hide('deploy');
  const state = layout.ToJSON();
  state.hidden.deploy = { zone: 'float', node: 'T99' };
  const reloaded = DockLayout.FromJSON(state, REGISTRY);
  reloaded.Show('deploy');
  assert.equal(reloaded.ZoneOf(groupIdOf(reloaded, 'deploy')), 'left');
});

test('Move to a tab with an index reorders inside the same group', () =>
{
  const layout = defaultLayout();
  assert.equal(layout.Move('play', { kind: 'tab', node: 'T1', index: 0 }), true);
  assert.deepEqual(layout.nodes.T1.children, ['play', 'cards', 'items', 'effects', 'sandbox']);
  assert.equal(layout.Move('play', { kind: 'tab', node: 'T1', index: 0 }), false);
  assert.equal(layout.Move('play', { kind: 'tab', node: 'T1' }), false);
  assert.equal(layout.Move('play', { kind: 'tab', node: 'T1', index: 99 }), true);
  assert.deepEqual(layout.nodes.T1.children, ['cards', 'items', 'effects', 'sandbox', 'play']);
  assert.equal(layout.Move('play', { kind: 'tab', node: 'T1', index: 99 }), false);
});

test('Normalize flattens a split nested in a split of the same direction', () =>
{
  const state = defaultLayout().ToJSON();
  state.nodes.S1 = {
    kind: 'split',
    direction: 'row',
    children: ['T1', 'S2'],
    sizes: [0.6, 0.4],
  };
  state.nodes.S2 = {
    kind: 'split',
    direction: 'row',
    children: ['T3', 'T2'],
    sizes: [0.25, 0.75],
  };
  state.zones.center = 'S1';
  state.zones.right = [];
  state.zones.left = [];
  const json = DockLayout.FromJSON(state, REGISTRY).ToJSON();
  assert.deepEqual(json.nodes.S1.children, ['T1', 'T3', 'T2']);
  assert.equal(json.nodes.S2, undefined);
  assert.deepEqual(json.nodes.S1.sizes.map((size) => size.toFixed(SIZE_PLACES)), [
    '0.600',
    '0.100',
    '0.300',
  ]);
});

test('Moves that nest same-direction splits end up flat', () =>
{
  const layout = defaultLayout();
  layout.Move('items', { kind: 'split', node: 'T1', side: 'right' });
  layout.Move('sandbox', { kind: 'split', node: 'T1', side: 'bottom' });
  layout.Move('sandbox', { kind: 'split', node: 'T1', side: 'right' });
  const splits = Object.values(layout.ToJSON().nodes).filter((node) => node.kind === 'split');
  for (const split of splits)
  {
    const nested = split.children.map((id) => layout.nodes[id]).filter((child) => child.children);
    const sameDirection = nested.filter((child) => child.direction === split.direction);
    assert.equal(sameDirection.length, 0);
  }
  assertSplitSizesSumToOne(layout);
});

const BUILT_IN_NAMES = ['Default', 'Card editing', 'Wide gallery', 'Playtesting', 'Deploy & test'];

test('the built-in layouts are the five of the mockup, in order', () =>
{
  assert.deepEqual(Object.keys(LAYOUTS.layouts), BUILT_IN_NAMES);
  for (const name of BUILT_IN_NAMES)
  {
    const layout = DockLayout.FromConfig(LAYOUTS, name, REGISTRY);
    const placed = allPanes(layout).concat(Object.keys(layout.hidden)).sort();
    assert.deepEqual(placed, Object.keys(REGISTRY.panes).sort(), name);
    assertSplitSizesSumToOne(layout);
  }
});

test('Playtesting opens Play in the centre and pins Sandbox along the bottom', () =>
{
  const layout = DockLayout.FromConfig(LAYOUTS, 'Playtesting', REGISTRY);
  const json = layout.ToJSON();
  assert.equal(layout.FindGroup('play').active, 'play');
  assert.equal(layout.ZoneOf(groupIdOf(layout, 'sandbox')), 'bottom');
  assert.equal(layout.ZoneOf(groupIdOf(layout, 'play')), 'center');
  assert.equal(json.autoHide.bottom, false);
  assert.equal(json.autoHide.left, false);
});

test('Deploy & test pins Deploy on the left and splits Play right of the gallery', () =>
{
  const layout = DockLayout.FromConfig(LAYOUTS, 'Deploy & test', REGISTRY);
  const json = layout.ToJSON();
  assert.equal(json.autoHide.left, false);
  assert.equal(layout.ZoneOf(groupIdOf(layout, 'deploy')), 'left');
  const split = json.nodes[json.zones.center];
  assert.equal(split.kind, 'split');
  assert.equal(split.direction, 'row');
  assert.equal(split.children[0], groupIdOf(layout, 'cards'));
  assert.equal(split.children[1], groupIdOf(layout, 'play'));
  assert.deepEqual(split.sizes, [0.6, 0.4]);
});

test('Card editing and Wide gallery keep their definitions', () =>
{
  const editing = DockLayout.FromConfig(LAYOUTS, 'Card editing', REGISTRY);
  assert.equal(editing.IsHidden('deploy'), true);
  assert.ok(editing.FindGroup('properties'));
  const wide = DockLayout.FromConfig(LAYOUTS, 'Wide gallery', REGISTRY);
  assert.deepEqual(wide.ToJSON().autoHide, { left: true, right: true, bottom: true });
});

test('Adopt takes over another layout in place', () =>
{
  const layout = defaultLayout();
  const other = DockLayout.FromConfig(LAYOUTS, 'Playtesting', REGISTRY);
  const zones = layout.zones;
  layout.Adopt(other);
  assert.deepEqual(layout.ToJSON(), other.ToJSON());
  assert.notEqual(layout.zones, zones);
  layout.Move('play', { kind: 'zone', zone: 'bottom', index: 0 });
  assert.ok(layout.FindGroup('play'), 'moves work on the adopted state');
  const ids = Object.keys(layout.nodes);
  assert.equal(new Set(ids).size, ids.length);
  layout.Move('cards', { kind: 'float', rect: {} });
  assert.ok(!ids.includes(layout.FindGroup('cards').id), 'new ids never collide');
});

const SECTION_PANE = 'section:properties:basics';

test('a torn-off section becomes a pane of the section family, placed at its home zone', () =>
{
  const layout = defaultLayout();
  const paneId = layout.AddSectionPane('properties', 'basics');
  assert.equal(paneId, SECTION_PANE);
  assert.deepEqual(layout.sectionPanes[paneId], { host: 'properties', section: 'basics' });
  assert.equal(layout.ZoneOf(groupIdOf(layout, paneId)), 'right', 'the family home is the right');
  assert.equal(layout.registry.panes[paneId].family, 'section');
  assert.equal(REGISTRY.panes[paneId], undefined, 'the shared registry is not changed');
  assert.equal(ResolvePane(layout.registry, paneId).ownHeader, true);
  assert.equal(ResolvePane(layout.registry, paneId).closable, true);
});

test('section panes are saved in the layout and come back with it', () =>
{
  const layout = defaultLayout();
  layout.AddSectionPane('properties', 'basics');
  layout.Move(SECTION_PANE, { kind: 'float', rect: { left: 10, top: 20 } });
  const json = layout.ToJSON();
  const saved = { host: 'properties', section: 'basics' };
  assert.deepEqual(json.sectionPanes, { [SECTION_PANE]: saved });
  const reloaded = DockLayout.FromJSON(json, REGISTRY);
  assert.deepEqual(reloaded.ToJSON(), json);
  assert.equal(reloaded.ZoneOf(groupIdOf(reloaded, SECTION_PANE)), 'float');
  assert.equal(reloaded.registry.panes[SECTION_PANE].section, 'basics');
});

test('a saved section pane with a missing host or a bad shape is dropped', () =>
{
  const json = defaultLayout().ToJSON();
  json.nodes.T3.children.push('section:ghost:one', 'section:properties:');
  json.sectionPanes = {
    'section:ghost:one': { host: 'ghost', section: 'one' },
    'section:properties:': { host: 'properties', section: '' },
    'section:junk': 'text',
  };
  const layout = DockLayout.FromJSON(json, REGISTRY);
  assert.deepEqual(layout.sectionPanes, {});
  assert.equal(layout.FindGroup('section:ghost:one'), null);
  assert.deepEqual(allPanes(layout).sort(), Object.keys(REGISTRY.panes).sort());
});

test('putting a section back removes its pane everywhere', () =>
{
  const layout = defaultLayout();
  layout.AddSectionPane('properties', 'basics');
  layout.Hide(SECTION_PANE);
  assert.equal(layout.IsHidden(SECTION_PANE), true);
  assert.equal(layout.RemoveSectionPane(SECTION_PANE), true);
  assert.equal(layout.IsHidden(SECTION_PANE), false);
  assert.deepEqual(layout.sectionPanes, {});
  assert.equal(layout.registry.panes[SECTION_PANE], undefined);
  assert.equal(layout.RemoveSectionPane(SECTION_PANE), false);
  layout.AddSectionPane('properties', 'basics');
  layout.Move(SECTION_PANE, { kind: 'float', rect: {} });
  layout.RemoveSectionPane(SECTION_PANE);
  assert.deepEqual(Object.keys(layout.floats), [], 'its window goes with it');
  assert.deepEqual(allPanes(layout).sort(), Object.keys(REGISTRY.panes).sort());
});

test('Adopt carries the section panes, and a built-in has none', () =>
{
  const layout = defaultLayout();
  const other = defaultLayout();
  other.AddSectionPane('properties', 'basics');
  layout.Adopt(other);
  assert.ok(layout.sectionPanes[SECTION_PANE]);
  assert.ok(layout.registry.panes[SECTION_PANE]);
  for (const name of Object.keys(LAYOUTS.layouts))
  {
    assert.deepEqual(DockLayout.FromConfig(LAYOUTS, name, REGISTRY).sectionPanes, {});
  }
});

function withoutPane(paneId)
{
  const registry = {
    ...REGISTRY,
    panes: Object.fromEntries(Object.entries(REGISTRY.panes).filter(([id]) => id !== paneId)),
  };
  return registry;
}

test('a pane that is remembered and then left out of the registry comes back to its place', () =>
{
  const layout = defaultLayout();
  layout.Move('sandbox', { kind: 'zone', zone: 'bottom', index: 0 });
  layout.Activate('items');
  assert.equal(layout.RememberPlace('sandbox'), true);
  const repaired = DockLayout.FromJSON(layout.ToJSON(), withoutPane('sandbox'));
  assert.equal(repaired.FindGroup('sandbox'), null);
  assert.deepEqual(Object.keys(repaired.remembered), ['sandbox'], 'the place is kept meanwhile');
  const back = DockLayout.FromJSON(repaired.ToJSON(), REGISTRY);
  assert.equal(back.ZoneOf(groupIdOf(back, 'sandbox')), 'bottom', 'not at its home, the centre');
  assert.deepEqual(back.remembered, {}, 'the memory is used up');
});

test('a returning pane joins its old group without taking the front, unless it was the front', () =>
{
  const layout = defaultLayout();
  layout.Activate('items');
  layout.RememberPlace('sandbox');
  const gone = DockLayout.FromJSON(layout.ToJSON(), withoutPane('sandbox'));
  const back = DockLayout.FromJSON(gone.ToJSON(), REGISTRY);
  assert.equal(groupIdOf(back, 'sandbox'), 'T1');
  assert.equal(back.FindGroup('sandbox').active, 'items', 'focus stays where it was');
  const front = defaultLayout();
  front.Activate('sandbox');
  front.RememberPlace('sandbox');
  const frontGone = DockLayout.FromJSON(front.ToJSON(), withoutPane('sandbox'));
  const frontBack = DockLayout.FromJSON(frontGone.ToJSON(), REGISTRY);
  assert.equal(frontBack.FindGroup('sandbox').active, 'sandbox', 'it was the front tab');
});

test('a remembered place whose group is gone falls back to its zone, then to home', () =>
{
  const layout = defaultLayout();
  layout.Move('sandbox', { kind: 'zone', zone: 'bottom', index: 0 });
  layout.RememberPlace('sandbox');
  const gone = DockLayout.FromJSON(layout.ToJSON(), withoutPane('sandbox'));
  assert.deepEqual(gone.zones.bottom, [], 'its group went with it');
  const back = DockLayout.FromJSON(gone.ToJSON(), REGISTRY);
  assert.equal(back.ZoneOf(groupIdOf(back, 'sandbox')), 'bottom');
  const floaty = defaultLayout();
  floaty.Move('sandbox', { kind: 'float', rect: {} });
  floaty.RememberPlace('sandbox');
  const floatGone = DockLayout.FromJSON(floaty.ToJSON(), withoutPane('sandbox'));
  const floatBack = DockLayout.FromJSON(floatGone.ToJSON(), REGISTRY);
  assert.equal(floatBack.ZoneOf(groupIdOf(floatBack, 'sandbox')), 'center', 'a float returns home');
});

test('remembering a pane that is not there does nothing, and junk memories are dropped', () =>
{
  const layout = defaultLayout();
  assert.equal(layout.RememberPlace('ghost'), false);
  const json = defaultLayout().ToJSON();
  json.remembered = {
    good: { zone: 'left', node: 'T2', wasFront: true },
    bad: 'text',
    worse: { zone: 4 },
  };
  assert.deepEqual(Object.keys(DockLayout.FromJSON(json, REGISTRY).remembered), ['good']);
});

test('remembered places are saved, kept by Adopt and never reuse their node ids', () =>
{
  const layout = defaultLayout();
  layout.Move('sandbox', { kind: 'zone', zone: 'bottom', index: 0 });
  layout.RememberPlace('sandbox');
  const reloaded = DockLayout.FromJSON(layout.ToJSON(), withoutPane('sandbox'));
  const other = defaultLayout();
  other.Adopt(reloaded);
  assert.ok(other.remembered.sandbox);
  const rememberedNode = other.remembered.sandbox.node;
  other.Move('cards', { kind: 'float', rect: {} });
  assert.notEqual(other.FindGroup('cards').id, rememberedNode);
});

test('a pane that was closed when it left comes back closed, with its old place kept', () =>
{
  const layout = defaultLayout();
  layout.Hide('sandbox');
  assert.equal(layout.RememberPlace('sandbox'), true);
  const gone = DockLayout.FromJSON(layout.ToJSON(), withoutPane('sandbox'));
  assert.equal(gone.IsHidden('sandbox'), false, 'unknown panes are not kept as hidden');
  const back = DockLayout.FromJSON(gone.ToJSON(), REGISTRY);
  assert.equal(back.IsHidden('sandbox'), true);
  assert.equal(back.FindGroup('sandbox'), null);
  back.Show('sandbox');
  assert.equal(groupIdOf(back, 'sandbox'), 'T1');
});

test('a returning pane takes its old position among its tabs', () =>
{
  const layout = defaultLayout();
  layout.RememberPlace('effects');
  const gone = DockLayout.FromJSON(layout.ToJSON(), withoutPane('effects'));
  const back = DockLayout.FromJSON(gone.ToJSON(), REGISTRY);
  assert.deepEqual(back.nodes.T1.children, layout.nodes.T1.children);
});
