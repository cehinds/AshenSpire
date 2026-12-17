// A floating pane's pin docks it back to where it last sat in the docks, not to a fixed home.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DockBack,
  MoveTo,
} from '../tools/score-studio/studio/workspace/panels/panelsModelMove.js';
import {
  ApplyPanelsLayout,
  DefaultPanels,
  PanelsLayoutJson,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import { Detach } from '../tools/score-studio/studio/workspace/panels/panelsModel.js';
import { RaisedOrder } from '../tools/score-studio/studio/workspace/panels/panelsFloat.js';
import {
  HidePane,
  Redock,
  SetAutoHide,
} from '../tools/score-studio/studio/workspace/panels/panelsModelDocks.js';
import { NormalizeLayout } from '../tools/score-studio/studio/workspace/panels/panelsNormalize.js';
import { DockZoneOf, HiddenZoneOf } from '../tools/score-studio/studio/workspace/panels/panelsQueries.js';

const PANE = 'F';
const FLOAT_RECT = { x: 40, y: 40, w: 320, h: 240 };
const fresh = () => NormalizeLayout(DefaultPanels());
const floatTarget = { type: 'float', rect: FLOAT_RECT };

test('floating a pane then pinning it docks it back in place', () =>
{
  const panels = fresh();
  const before = JSON.stringify(panels.tree.P);
  MoveTo(panels, PANE, floatTarget);
  assert.ok(panels.floats[PANE]);
  DockBack(panels, PANE);
  assert.equal(panels.floats[PANE], undefined);
  assert.equal(JSON.stringify(panels.tree.P), before);
});

test('move a pane, float it, pin it: it returns to where it was moved to', () =>
{
  const panels = fresh();
  MoveTo(panels, PANE, { type: 'zone', zone: 'left' });
  assert.equal(DockZoneOf(panels, PANE), 'left');
  MoveTo(panels, PANE, floatTarget);
  DockBack(panels, PANE);
  assert.equal(DockZoneOf(panels, PANE), 'left');
  assert.equal(panels.floats[PANE], undefined);
});

test('a pane docked again after floating returns to its newest place', () =>
{
  const panels = fresh();
  MoveTo(panels, PANE, floatTarget);
  MoveTo(panels, PANE, { type: 'zone', zone: 'bottom' });
  MoveTo(panels, PANE, floatTarget);
  DockBack(panels, PANE);
  assert.equal(DockZoneOf(panels, PANE), 'bottom');
});

test('a pane that was never docked falls back to its home', () =>
{
  const panels = fresh();
  panels.floats.K = FLOAT_RECT;
  DockBack(panels, 'K');
  assert.equal(panels.floats.K, undefined);
});

test('the remembered place, with its zone, survives a saved layout round trip', () =>
{
  const panels = fresh();
  MoveTo(panels, PANE, { type: 'zone', zone: 'left' });
  MoveTo(panels, PANE, floatTarget);
  const saved = JSON.parse(JSON.stringify(PanelsLayoutJson(panels, {}, [])));
  const loaded = ApplyPanelsLayout(saved, {}).panels;
  assert.deepEqual(loaded.paneHome[PANE], panels.paneHome[PANE]);
  assert.equal(loaded.paneHome[PANE].zone, 'left');
  DockBack(loaded, PANE);
  assert.equal(DockZoneOf(loaded, PANE), 'left');
});

test('floating a pane from an auto-hide flyout keeps the place it was hidden from', () =>
{
  const panels = fresh();
  MoveTo(panels, PANE, { type: 'zone', zone: 'left' });
  HidePane(panels, PANE);
  assert.equal(HiddenZoneOf(panels, PANE), 'left');
  MoveTo(panels, PANE, floatTarget);
  assert.equal(HiddenZoneOf(panels, PANE), null);
  assert.ok(panels.floats[PANE]);
  DockBack(panels, PANE);
  assert.equal(DockZoneOf(panels, PANE), 'left');
  assert.equal(panels.floats[PANE], undefined);
});

test('a pressed floating window goes last in the stacking order, the rest keep theirs', () =>
{
  assert.deepEqual(RaisedOrder(['a', 'b', 'c'], 'a'), ['b', 'c', 'a']);
  assert.deepEqual(RaisedOrder(['a', 'b', 'c'], 'c'), ['a', 'b', 'c']);
});

test('pinning a floated pane whose old stack was closed docks it in the saved dock', () =>
{
  const panels = fresh();
  MoveTo(panels, PANE, floatTarget);
  Detach(panels, 'P');
  DockBack(panels, PANE);
  assert.equal(panels.floats[PANE], undefined);
  assert.equal(DockZoneOf(panels, PANE), 'right');
  assert.equal(panels.tree.P.includes(PANE), false);
});

// Every pane sits in exactly one place: a tree list, a dock zone, or a float.
function placesOf(panels, id)
{
  const lists = [...Object.values(panels.tree), ...Object.values(panels.zones)];
  const listed = lists.filter((list) => list.includes(id)).length;
  return listed + (panels.floats[id]
    ? 1
    : 0);
}

test('pinning a pane whose partner also floated never leaves it in two places', () =>
{
  const panels = fresh();
  MoveTo(panels, 'F', floatTarget);
  MoveTo(panels, 'D', floatTarget);
  DockBack(panels, 'F');
  assert.equal(placesOf(panels, 'F'), 1);
  assert.equal(placesOf(panels, 'D'), 1);
  assert.equal(panels.floats.F, undefined);
});

test('a pane docks back once in every float and close sequence', () =>
{
  const panels = fresh();
  MoveTo(panels, 'F', floatTarget);
  Detach(panels, 'P');
  MoveTo(panels, 'D', floatTarget);
  DockBack(panels, 'F');
  DockBack(panels, 'D');
  ['F', 'D', 'P'].forEach((id) => assert.ok(placesOf(panels, id) <= 1, id));
});

test('pinning a pane whose old stack is floating docks it in the saved dock', () =>
{
  const panels = fresh();
  MoveTo(panels, 'F', floatTarget);
  MoveTo(panels, 'P', floatTarget);
  DockBack(panels, 'F');
  assert.ok(DockZoneOf(panels, 'F'));
  assert.equal(placesOf(panels, 'F'), 1);
  assert.equal(panels.tree.P.includes('F'), false);
});

test('the pin of a pane hidden alone in an auto-hidden dock docks it and pins the dock open', () =>
{
  const panels = fresh();
  const zone = DockZoneOf(panels, PANE);
  assert.ok(HidePane(panels, PANE));
  SetAutoHide(panels, zone, true);
  Redock(panels, zone, PANE);
  assert.equal(HiddenZoneOf(panels, PANE), null);
  assert.equal(DockZoneOf(panels, PANE), zone);
  assert.equal(panels.autoHide[zone], false);
});

test('the pin of a pane hidden alone in an open dock leaves the dock as it was', () =>
{
  const panels = fresh();
  const zone = DockZoneOf(panels, PANE);
  const before = { ...panels.autoHide };
  assert.ok(HidePane(panels, PANE));
  Redock(panels, zone, PANE);
  assert.equal(HiddenZoneOf(panels, PANE), null);
  assert.deepEqual(panels.autoHide, before);
});
