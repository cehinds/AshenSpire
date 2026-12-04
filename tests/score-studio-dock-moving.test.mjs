// Moving panes in the dock workspace: float rects, drop targets and the move each makes, the dock
// menu per family, and the auto hide flyout state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import { fakeStudioPage, memoryStorage, startWorkspace } from './helpers/dock-workspace-fixture.mjs';
import { REGISTRY } from './helpers/dock-registry.mjs';
import { ResolvePane } from '../tools/score-studio/studio/dock/dockConfig.js';
import { DockLayout } from '../tools/score-studio/studio/dock/dockLayout.js';
import {
  BuildDropHandles,
  DropTarget,
  GroupUnder,
  HitDropHandle,
} from '../tools/score-studio/studio/dock/dockDropTargets.js';
import {
  ClampFloatRect,
  FloatRectAt,
  MoveFloatRect,
  ResizeFloatRect,
} from '../tools/score-studio/studio/dock/dockFloatRect.js';
import { FlyoutState } from '../tools/score-studio/studio/dock/dockFlyout.js';
import {
  DockActionTarget,
  DockMenuItems,
} from '../tools/score-studio/studio/dock/dockMenu.js';

const DOCK_DIR = '../tools/score-studio/studio/dock/';
const readDockJson = (name) => JSON.parse(
  readFileSync(new URL(`${DOCK_DIR}${name}`, import.meta.url), 'utf8'),
);
const LAYOUTS = readDockJson('dockLayouts.json');
const WORKSPACE = readDockJson('dockWorkspace.json');
const echo = (key) => key;
const resolve = (paneId) => ResolvePane(REGISTRY, paneId);
const defaultLayout = () => DockLayout.FromConfig(LAYOUTS, 'Default', REGISTRY);
const rect = (left, top, width, height) => ({ left, top, width, height });
const AREA = { width: 1000, height: 700 };
const FLOAT = WORKSPACE.float;

test('ClampFloatRect keeps the size within limits and enough of the window on screen', () =>
{
  const clamped = ClampFloatRect(rect(-5000, -40, 10, 10), AREA);
  assert.equal(clamped.width, FLOAT.minWidthPx);
  assert.equal(clamped.height, FLOAT.minHeightPx);
  assert.equal(clamped.left, FLOAT.minVisiblePx - clamped.width);
  assert.equal(clamped.top, 0);
  const far = ClampFloatRect(rect(5000, 5000, 400, 300), AREA);
  assert.equal(far.left, AREA.width - FLOAT.minVisiblePx);
  assert.equal(far.top, AREA.height - FLOAT.titleHeightPx);
  const huge = ClampFloatRect(rect(0, 0, 9000, 9000), AREA);
  assert.equal(huge.width, AREA.width);
  assert.equal(huge.height, AREA.height);
  assert.deepEqual(ClampFloatRect(rect(10, 20, 400, 300), AREA), rect(10, 20, 400, 300));
});

test('MoveFloatRect moves by the travel and stays on screen', () =>
{
  assert.deepEqual(
    MoveFloatRect(rect(100, 100, 400, 300), { x: 30, y: -20 }, AREA),
    rect(130, 80, 400, 300),
  );
  assert.equal(MoveFloatRect(rect(100, 100, 400, 300), { x: 0, y: -900 }, AREA).top, 0);
});

test('ResizeFloatRect moves only the edges its handle owns and respects the minimum', () =>
{
  const start = rect(200, 200, 400, 300);
  const travel = { x: 50, y: 30 };
  assert.deepEqual(ResizeFloatRect(start, 'e', travel, AREA), rect(200, 200, 450, 300));
  assert.deepEqual(ResizeFloatRect(start, 's', travel, AREA), rect(200, 200, 400, 330));
  assert.deepEqual(ResizeFloatRect(start, 'se', travel, AREA), rect(200, 200, 450, 330));
  assert.deepEqual(ResizeFloatRect(start, 'w', travel, AREA), rect(250, 200, 350, 300));
  assert.deepEqual(ResizeFloatRect(start, 'n', travel, AREA), rect(200, 230, 400, 270));
  assert.deepEqual(ResizeFloatRect(start, 'nw', travel, AREA), rect(250, 230, 350, 270));
  assert.deepEqual(ResizeFloatRect(start, 'ne', travel, AREA), rect(200, 230, 450, 270));
  assert.deepEqual(ResizeFloatRect(start, 'sw', travel, AREA), rect(250, 200, 350, 330));
  const squeezed = ResizeFloatRect(start, 'w', { x: 900, y: 0 }, AREA);
  assert.equal(squeezed.width, FLOAT.minWidthPx);
  assert.equal(squeezed.left + squeezed.width, start.left + start.width, 'the far edge stays');
  const grown = ResizeFloatRect(start, 'e', { x: 9000, y: 0 }, AREA);
  assert.equal(grown.width, AREA.width);
});

test('FloatRectAt puts a new window under the pointer, inside the workspace', () =>
{
  const area = rect(100, 50, 1000, 700);
  const placed = FloatRectAt({ x: 600, y: 80 }, area);
  assert.equal(placed.width, FLOAT.defaultWidthPx);
  assert.equal(placed.left, 600 - 100 - FLOAT.defaultWidthPx * FLOAT.pointerOffsetX);
  assert.equal(placed.top, 80 - 50 - FLOAT.pointerOffsetY);
  const corner = FloatRectAt({ x: 5000, y: 5000 }, area);
  assert.ok(corner.left <= area.width - FLOAT.minVisiblePx);
  assert.ok(corner.top <= area.height - FLOAT.titleHeightPx);
});

// A workspace of 1000x700 with a left tool zone, the centre and a right tool zone.
const GEOMETRY = {
  workspace: rect(0, 0, 1000, 700),
  zones: {
    left: rect(0, 0, 200, 700),
    center: rect(205, 0, 590, 700),
    right: rect(800, 0, 200, 700),
    bottom: rect(0, 700, 0, 0),
  },
  zoneSizes: { left: 200, right: 200, bottom: 220 },
  groups: [
    { id: 'T2', rect: rect(0, 0, 200, 700) },
    { id: 'T1', rect: rect(205, 0, 590, 700) },
    { id: 'T3', rect: rect(800, 0, 200, 700) },
  ],
};
const centreOf = (box) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });

test('GroupUnder picks the smallest group holding the point', () =>
{
  const nested = [
    { id: 'outer', rect: rect(0, 0, 500, 500) },
    { id: 'inner', rect: rect(100, 100, 100, 100) },
  ];
  assert.equal(GroupUnder(nested, { x: 150, y: 150 }).id, 'inner');
  assert.equal(GroupUnder(nested, { x: 400, y: 400 }).id, 'outer');
  assert.equal(GroupUnder(nested, { x: 900, y: 900 }), null);
});

test('the handles are the outer guides plus a compass on the group under the pointer', () =>
{
  const outside = BuildDropHandles(GEOMETRY, { x: 5000, y: 5000 });
  assert.deepEqual(outside.map((handle) => handle.id), [
    'guide-left',
    'guide-right',
    'guide-bottom',
    'guide-center',
  ]);
  const over = BuildDropHandles(GEOMETRY, { x: 400, y: 300 });
  const compass = over.filter((handle) => handle.id.startsWith('compass-'));
  assert.deepEqual(compass.map((handle) => handle.id).sort(), [
    'compass-bottom',
    'compass-center',
    'compass-left',
    'compass-right',
    'compass-top',
  ]);
  const centre = compass.find((handle) => handle.id === 'compass-center');
  assert.deepEqual(centreOf(centre.rect), centreOf(GEOMETRY.groups[1].rect));
  assert.deepEqual(centre.preview, GEOMETRY.groups[1].rect);
});

const handleById = (handles, id) => handles.find((handle) => handle.id === id);

test('every handle names the move it makes and a preview where it lands', () =>
{
  const handles = BuildDropHandles(GEOMETRY, { x: 400, y: 300 });
  const group = GEOMETRY.groups[1].rect;
  assert.deepEqual(handleById(handles, 'compass-center').target, { kind: 'tab', node: 'T1' });
  const halfWidth = group.width / 2;
  const halfHeight = group.height / 2;
  const sides = {
    'compass-left': ['left', rect(group.left, group.top, halfWidth, group.height)],
    'compass-right': ['right', rect(group.left + halfWidth, group.top, halfWidth, group.height)],
    'compass-top': ['top', rect(group.left, group.top, group.width, halfHeight)],
    'compass-bottom': [
      'bottom',
      rect(group.left, group.top + halfHeight, group.width, halfHeight),
    ],
  };
  for (const [id, [side, preview]] of Object.entries(sides))
  {
    assert.deepEqual(handleById(handles, id).target, { kind: 'split', node: 'T1', side });
    assert.deepEqual(handleById(handles, id).preview, preview);
  }
  assert.deepEqual(handleById(handles, 'guide-left').target, { kind: 'zone', zone: 'left' });
  assert.deepEqual(handleById(handles, 'guide-left').preview, GEOMETRY.zones.left);
  assert.deepEqual(handleById(handles, 'guide-right').target, { kind: 'zone', zone: 'right' });
  assert.deepEqual(handleById(handles, 'guide-center').target, { kind: 'zone', zone: 'center' });
  assert.deepEqual(handleById(handles, 'guide-bottom').target, { kind: 'zone', zone: 'bottom' });
  assert.deepEqual(
    handleById(handles, 'guide-bottom').preview,
    rect(0, 700 - 220, 1000, 220),
    'an empty zone previews a strip of its saved size',
  );
});

test('HitDropHandle finds the button under the pointer; a compass button wins', () =>
{
  const handles = BuildDropHandles(GEOMETRY, { x: 400, y: 300 });
  const left = handleById(handles, 'compass-left');
  assert.equal(HitDropHandle(handles, centreOf(left.rect)).id, 'compass-left');
  assert.equal(HitDropHandle(handles, { x: 400, y: 20 }), null);
  const overlap = [
    { id: 'guide', rect: rect(0, 0, 100, 100), target: 'guide' },
    { id: 'compass', rect: rect(50, 50, 100, 100), target: 'compass' },
  ];
  assert.equal(HitDropHandle(overlap, { x: 75, y: 75 }).id, 'compass');
});

test('a drop outside every handle floats the pane at the pointer', () =>
{
  const area = rect(0, 0, 1000, 700);
  const drop = DropTarget(null, { x: 500, y: 300 }, area);
  assert.equal(drop.kind, 'float');
  assert.deepEqual(drop.rect, FloatRectAt({ x: 500, y: 300 }, area));
  const handle = { id: 'compass-center', target: { kind: 'tab', node: 'T1' } };
  assert.deepEqual(DropTarget(handle, { x: 1, y: 1 }, area), handle.target);
});

function placeAfterDrop(handleId, point)
{
  const layout = defaultLayout();
  const handles = BuildDropHandles(GEOMETRY, point);
  const target = DropTarget(
    handleById(handles, handleId),
    point,
    GEOMETRY.workspace,
  );
  layout.Move('items', target);
  return layout;
}

test('dropping on each compass button and guide moves the pane where the preview showed', () =>
{
  const onCentre = { x: 400, y: 300 };
  let layout = placeAfterDrop('compass-center', { x: 900, y: 300 });
  assert.equal(layout.FindGroup('items').id, 'T3', 'centre joins the group as a tab');
  layout = placeAfterDrop('compass-right', onCentre);
  let json = layout.ToJSON();
  assert.equal(json.nodes[json.zones.center].direction, 'row');
  assert.equal(json.nodes[json.zones.center].children[1], layout.FindGroup('items').id);
  layout = placeAfterDrop('compass-left', onCentre);
  json = layout.ToJSON();
  assert.equal(json.nodes[json.zones.center].children[0], layout.FindGroup('items').id);
  layout = placeAfterDrop('compass-top', onCentre);
  json = layout.ToJSON();
  assert.equal(json.nodes[json.zones.center].direction, 'column');
  assert.equal(json.nodes[json.zones.center].children[0], layout.FindGroup('items').id);
  layout = placeAfterDrop('compass-bottom', onCentre);
  json = layout.ToJSON();
  assert.equal(json.nodes[json.zones.center].children[1], layout.FindGroup('items').id);
  assert.equal(layout.ZoneOf(layout.FindGroup('items').id), 'center');
  const guides = [['guide-left', 'left'], ['guide-right', 'right'], ['guide-bottom', 'bottom']];
  for (const [guide, zone] of guides)
  {
    layout = placeAfterDrop(guide, onCentre);
    assert.equal(layout.ZoneOf(layout.FindGroup('items').id), zone, guide);
  }
  layout = placeAfterDrop('guide-center', { x: 900, y: 300 });
  assert.equal(layout.FindGroup('items').id, 'T1');
  layout = defaultLayout();
  layout.Move('items', DropTarget(null, { x: 500, y: 300 }, GEOMETRY.workspace));
  assert.equal(layout.ZoneOf(layout.FindGroup('items').id), 'float');
});

test('the dock menu offers only what a pane family allows', () =>
{
  const actions = (paneId) => DockMenuItems(resolve(paneId), echo)
    .map((item) => item.separator ? 'separator' : item.action);
  assert.deepEqual(actions('cards'), [
    'dockLeft',
    'dockRight',
    'dockBottom',
    'float',
    'documentTab',
    'close',
  ].flatMap((name) => name === 'close' ? ['separator', name] : [name]));
  assert.deepEqual(actions('deploy'), [
    'dockLeft',
    'dockRight',
    'dockBottom',
    'float',
    'documentTab',
    'separator',
    'autoHide',
    'close',
  ]);
  assert.deepEqual(actions('properties'), [
    'dockLeft',
    'dockRight',
    'dockBottom',
    'float',
    'documentTab',
    'separator',
    'autoHide',
  ]);
  const bare = { id: 'x', draggable: true };
  assert.deepEqual(DockMenuItems(bare, echo).map((item) => item.action), [
    'dockLeft',
    'dockRight',
    'dockBottom',
    'float',
    'documentTab',
  ]);
  assert.deepEqual(DockMenuItems({ id: 'y' }, echo), []);
});

test('menu items carry the pane id, their text key and their action', () =>
{
  const [first] = DockMenuItems(resolve('deploy'), echo);
  assert.deepEqual(first, {
    id: 'dockLeft',
    label: 'dock.menu.dockLeft',
    action: 'dockLeft',
    args: { paneId: 'deploy' },
  });
});

test('menu actions name their move; auto hide and close are not plain moves', () =>
{
  assert.deepEqual(DockActionTarget('dockLeft'), { kind: 'zone', zone: 'left' });
  assert.deepEqual(DockActionTarget('dockBottom'), { kind: 'zone', zone: 'bottom' });
  assert.deepEqual(DockActionTarget('documentTab'), { kind: 'zone', zone: 'center' });
  assert.deepEqual(
    DockActionTarget('float', rect(1, 2, 3, 4)),
    { kind: 'float', rect: rect(1, 2, 3, 4) },
  );
  assert.equal(DockActionTarget('autoHide'), null);
  assert.equal(DockActionTarget('close'), null);
  assert.equal(DockActionTarget('nonsense'), null);
  const layout = defaultLayout();
  layout.Move('items', DockActionTarget('dockRight'));
  assert.equal(layout.ZoneOf(layout.FindGroup('items').id), 'right');
  layout.Move('items', DockActionTarget('documentTab'));
  assert.equal(layout.FindGroup('items').id, 'T1');
});

test('the flyout state opens one pane, toggles it, and closes when it is no longer valid', () =>
{
  const flyout = new FlyoutState();
  assert.equal(flyout.IsOpen, false);
  flyout.Open('left', 'deploy');
  assert.deepEqual([flyout.IsOpen, flyout.Zone, flyout.PaneId], [true, 'left', 'deploy']);
  flyout.Toggle('left', 'deploy');
  assert.equal(flyout.IsOpen, false);
  flyout.Toggle('left', 'deploy');
  flyout.Toggle('right', 'properties');
  assert.deepEqual([flyout.Zone, flyout.PaneId], ['right', 'properties']);
  assert.equal(flyout.Validate(() => true), true);
  assert.equal(flyout.Validate((zone) => zone === 'left'), false);
  assert.equal(flyout.PaneId, null);
  assert.equal(flyout.Validate(() => true), false);
});

test('every drop guide has a glyph, and the guides are 32px squares', () =>
{
  assert.equal(WORKSPACE.drop.buttonPx, 32);
  const handles = BuildDropHandles(GEOMETRY, { x: 400, y: 300 });
  for (const handle of handles)
  {
    assert.ok(WORKSPACE.drop.glyphs[handle.id], `${handle.id} has a glyph`);
    assert.equal(handle.rect.width, 32);
    assert.equal(handle.rect.height, 32);
  }
  assert.equal(WORKSPACE.drop.glyphs['compass-center'], '▣');
});

test('a floating window wins over the docked group beneath it, the topmost window first', () =>
{
  const groups = [
    { id: 'dock', rect: { left: 0, top: 0, width: 800, height: 600 }, floatOrder: null },
    { id: 'low', rect: { left: 100, top: 100, width: 300, height: 300 }, floatOrder: 0 },
    { id: 'high', rect: { left: 200, top: 200, width: 300, height: 300 }, floatOrder: 1 },
    { id: 'small', rect: { left: 220, top: 220, width: 50, height: 50 }, floatOrder: 1 },
  ];
  assert.equal(GroupUnder(groups, { x: 150, y: 150 }).id, 'low', 'over a float, not the dock');
  assert.equal(GroupUnder(groups, { x: 350, y: 350 }).id, 'high', 'the topmost float wins');
  assert.equal(GroupUnder(groups, { x: 230, y: 230 }).id, 'small', 'inside one float, the smallest group');
  assert.equal(GroupUnder(groups, { x: 700, y: 500 }).id, 'dock', 'over empty dock area, the dock group');
});

test('the renderer geometry lists the groups of floating windows, with their stacking order', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    started.actions.MovePane('items', { kind: 'float', rect: { left: 40, top: 40 } });
    started.actions.MovePane('effects', { kind: 'float', rect: { left: 80, top: 80 } });
    const groups = started.renderer.Geometry().groups;
    const floating = groups.filter((group) => group.floatOrder !== null);
    assert.equal(floating.length, 2);
    assert.deepEqual(floating.map((group) => group.floatOrder), [0, 1]);
    assert.ok(groups.some((group) => group.floatOrder === null), 'docked groups are still listed');
    started.Teardown();
  });
});
