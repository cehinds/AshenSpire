// The History pane's timeline: the undo and redo stacks as one list of states, each named by
// what changed from the one before, and what a click on an entry must do.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildTimeline,
  ChangedAreas,
  StepsFor,
} from '../tools/score-studio/studio/history/historyTimeline.js';
import timelineTable from '../tools/score-studio/studio/history/historyTimeline.json' with { type: 'json' };

const snap = (values) => JSON.stringify(values);
const base = { cards: [1], items: [1], scoring: { a: 1 } };
const withCards = { ...base, cards: [1, 2] };
const withItems = { ...withCards, items: [1, 2] };
const both = { ...withItems, scoring: { a: 2 } };

test('changed areas are the top-level keys whose content differs, named from JSON', () =>
{
  assert.deepEqual(ChangedAreas(snap(base), snap(withCards)), ['cards']);
  assert.deepEqual(ChangedAreas(snap(withItems), snap(both)), ['scoring']);
  assert.deepEqual(ChangedAreas(snap(base), snap(base)), []);
  assert.deepEqual(ChangedAreas('not json', snap(base)), []);
  assert.ok(timelineTable.areas.cards && timelineTable.areas.scoring);
});

test('the timeline lists the past, the current state and the redo states in order', () =>
{
  const entries = BuildTimeline({
    undoStack: [snap(base), snap(withCards)],
    redoStack: [snap(both), snap(withItems)],
    current: snap(withItems),
  });
  assert.equal(entries.length, 5);
  assert.deepEqual(entries.map((entry) => entry.kind), [
    'past',
    'past',
    'current',
    'future',
    'future',
  ]);
  assert.deepEqual(entries.map((entry) => entry.index), [0, 1, 2, 3, 4]);
});

test('each entry is labelled by the areas that changed from the entry before it', () =>
{
  const entries = BuildTimeline({
    undoStack: [snap(base), snap(withCards)],
    redoStack: [snap(both)],
    current: snap(withItems),
  });
  assert.deepEqual(entries.map((entry) => entry.areas), [[], ['cards'], ['items'], ['scoring']]);
});

test('clicking an entry steps back or forward by the distance from the current one', () =>
{
  const entries = BuildTimeline({
    undoStack: [snap(base), snap(withCards)],
    redoStack: [snap(both)],
    current: snap(withItems),
  });
  assert.deepEqual(StepsFor(entries, 0), { undo: 2, redo: 0 });
  assert.deepEqual(StepsFor(entries, 2), { undo: 0, redo: 0 });
  assert.deepEqual(StepsFor(entries, 3), { undo: 0, redo: 1 });
  assert.deepEqual(StepsFor(entries, 9), { undo: 0, redo: 0 });
});

test('with nothing to undo or redo there is just the current state', () =>
{
  const entries = BuildTimeline({
    undoStack: [],
    redoStack: [],
    current: snap(base),
  });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'current');
});

test('the History pane is a feature that names its module, off until Settings turns it on', async () =>
{
  const features = (await import('../tools/score-studio/studio/features/features.json', { with: { type: 'json' } })).default.features;
  const modules = (await import('../tools/score-studio/studio/studioModules.json', { with: { type: 'json' } })).default.modules;
  const entry = features.find((feature) => feature.id === 'history');
  assert.equal(entry.enabled, false);
  assert.equal(entry.module, 'historyPane');
  assert.deepEqual(entry.hosts, ['pane']);
  const wiring = modules.find((module) => module.id === 'historyPane');
  assert.ok(wiring, 'the module is in the manifest');
  assert.equal(wiring.wiredByBoot, undefined, 'no registration step: the loader finds Create');
});

test('an entry takes the label the earlier state recorded for the change after it', () =>
{
  const labelled = { ...base, nextLabel: 'Moved Text box' };
  const entries = BuildTimeline({
    undoStack: [snap(labelled)],
    redoStack: [],
    current: snap(withCards),
  });
  assert.deepEqual(entries.map((entry) => entry.label), [null, 'Moved Text box']);
  assert.deepEqual(entries.map((entry) => entry.areas), [[], ['cards']]);
});

test('the label key never counts as a changed area', () =>
{
  const before = snap({ ...base, nextLabel: 'one' });
  const after = snap({ ...base, nextLabel: 'two' });
  assert.deepEqual(ChangedAreas(before, after), []);
});
