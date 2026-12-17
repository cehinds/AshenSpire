// Which pane heads show the pin: by default only undocked panes (floating, or auto-hidden in a
// flyout), which it docks back; the older rules stay as config modes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/score-studio-pane-pins.json' with { type: 'json' };
import { PaneOwnsPin } from '../tools/score-studio/studio/workspace/panels/panelsNode.js';

const UNDOCKED = 'undocked';
const TOP_PANES_ONLY = 'top';
const EVERY_PANE = 'all';
const { panels } = fixture;

test('only the outermost head of a dock stack shows the pin', () =>
{
  assert.equal(PaneOwnsPin(panels, fixture.outermost, TOP_PANES_ONLY), true);
  for (const nested of fixture.nested)
  {
    assert.equal(PaneOwnsPin(panels, nested, TOP_PANES_ONLY), false, nested);
  }
});

test('a pane alone in a dock, under a split or in a top tab group keeps its pin', () =>
{
  for (const alone of fixture.alone)
  {
    assert.equal(PaneOwnsPin(panels, alone, TOP_PANES_ONLY), true, alone);
  }
  assert.equal(PaneOwnsPin(panels, fixture.inTopGroup, TOP_PANES_ONLY), true);
  assert.equal(PaneOwnsPin(panels, fixture.inNestedGroup, TOP_PANES_ONLY), false);
});

test('an auto-hidden pane, and each pane inside one, keeps its pin to be pinned open again', () =>
{
  assert.equal(PaneOwnsPin(panels, fixture.hidden, TOP_PANES_ONLY), true);
  for (const inside of fixture.inHiddenStack)
  {
    assert.equal(PaneOwnsPin(panels, inside, TOP_PANES_ONLY), true, inside);
  }
});

test('with the rule off every pane shows its pin', () =>
{
  for (const id of fixture.everyPane)
  {
    assert.equal(PaneOwnsPin(panels, id, EVERY_PANE), true, id);
  }
});

test('by default a docked pane, nested or top, has no pin', () =>
{
  const docked = [fixture.outermost, ...fixture.nested, ...fixture.alone, fixture.inTopGroup];
  for (const id of docked)
  {
    assert.equal(PaneOwnsPin(panels, id, UNDOCKED), false, id);
  }
});

test('by default a floating pane and an auto-hidden pane have the pin', () =>
{
  assert.equal(PaneOwnsPin(panels, fixture.floating, UNDOCKED), true);
  assert.equal(PaneOwnsPin(panels, fixture.hidden, UNDOCKED), true);
  for (const inside of fixture.inHiddenStack)
  {
    assert.equal(PaneOwnsPin(panels, inside, UNDOCKED), true, inside);
  }
});
