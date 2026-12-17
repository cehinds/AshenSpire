// The History pane's view: it draws when history changes (an announced event), never on a timer,
// and a press made on a list that is out of date redraws instead of stepping to a wrong state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { CreateHistoryView } from '../tools/score-studio/studio/history/historyView.js';
import { ChangedAreas } from '../tools/score-studio/studio/history/historyTimeline.js';
import { EmitStudioEvent, OnStudioEvent, StudioEventNames } from '../tools/score-studio/studio/studioEvents.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const snap = (values) => JSON.stringify(values);

function setup(dom)
{
  const model = {
    revision: 1,
    undoStack: [snap({ cards: [1] })],
    redoStack: [],
    current: snap({ cards: [1, 2] }),
  };
  const steps = [];
  const view = CreateHistoryView({
    document: dom.document,
    text: (key) => key,
    getSnapshots: () => ({
      undoStack: model.undoStack,
      redoStack: model.redoStack,
      current: model.current,
    }),
    getRevision: () => model.revision,
    step: (counts) => steps.push(counts),
    onEvent: OnStudioEvent,
    events: StudioEventNames,
  });
  const rows = () => view.querySelectorAll('.history-row');
  return { model, steps, view, rows };
}

test('the view draws the entries at once and again when history changes', async () =>
{
  await withKitDom(async (dom) =>
  {
    const { model, view, rows } = setup(dom);
    assert.equal(rows().length, 2);
    model.undoStack.push(snap({ cards: [1, 2] }));
    model.current = snap({ cards: [1, 2, 3] });
    model.revision = 2;
    EmitStudioEvent(StudioEventNames.history);
    await tick();
    assert.equal(rows().length, 3);
    view.Dispose();
  });
});

test('nothing is drawn without an event, and a burst of events draws once', async () =>
{
  await withKitDom(async (dom) =>
  {
    const { model, view, rows } = setup(dom);
    const first = rows()[0];
    await tick();
    assert.equal(rows()[0], first, 'no timer redraws it');
    model.revision = 2;
    EmitStudioEvent(StudioEventNames.history);
    EmitStudioEvent(StudioEventNames.history);
    await tick();
    assert.notEqual(rows()[0], first);
    view.Dispose();
  });
});

test('pressing a row steps by the distance from the current state', () =>
{
  withKitDom((dom) =>
  {
    const { steps, rows, view } = setup(dom);
    rows()[0].click();
    assert.deepEqual(steps, [{ undo: 1, redo: 0 }]);
    view.Dispose();
  });
});

test('a press on a list that changed since it was drawn redraws and does not step', () =>
{
  withKitDom((dom) =>
  {
    const { model, steps, rows, view } = setup(dom);
    const stale = rows()[0];
    model.revision = 5;
    stale.click();
    assert.deepEqual(steps, []);
    assert.notEqual(rows()[0], stale, 'the list was redrawn');
    view.Dispose();
  });
});

test('Dispose stops listening', async () =>
{
  await withKitDom(async (dom) =>
  {
    const { model, view, rows } = setup(dom);
    view.Dispose();
    const first = rows()[0];
    model.revision = 3;
    EmitStudioEvent(StudioEventNames.history);
    await tick();
    assert.equal(rows()[0], first);
  });
});

test('labels for a pair of snapshots are worked out once', () =>
{
  const before = snap({ cards: [1], items: [1] });
  const after = snap({ cards: [1, 2], items: [1] });
  const realParse = JSON.parse;
  let parses = 0;
  JSON.parse = (...args) =>
  {
    parses += 1;
    return realParse(...args);
  };
  try
  {
    ChangedAreas(before, after);
    const first = parses;
    ChangedAreas(before, after);
    assert.equal(parses, first, 'the second call is answered from the memo');
    assert.ok(first > 0);
  }
  finally
  {
    JSON.parse = realParse;
  }
});
