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
import { NormalizeLayout } from '../tools/score-studio/studio/workspace/panels/panelsNormalize.js';
import { DockZoneOf } from '../tools/score-studio/studio/workspace/panels/panelsQueries.js';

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
