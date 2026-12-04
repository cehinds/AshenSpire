// A small bus for what changed in Studio: history, content, draft status, zoom, layout. Status
// items and the History pane subscribe instead of polling.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EmitStudioEvent,
  OnStudioEvent,
  StudioEventNames,
} from '../tools/score-studio/studio/studioEvents.js';

test('the event names come from JSON', () =>
{
  assert.deepEqual(
    Object.keys(StudioEventNames).sort(),
    ['branch', 'content', 'draft', 'history', 'historyStep', 'layout', 'zoom'],
  );
});

test('a listener hears its event and not the others', () =>
{
  const heard = [];
  const stop = OnStudioEvent(StudioEventNames.zoom, () => heard.push('zoom'));
  EmitStudioEvent(StudioEventNames.zoom);
  EmitStudioEvent(StudioEventNames.history);
  assert.deepEqual(heard, ['zoom']);
  stop();
});

test('unsubscribing stops it; a throwing listener does not stop the others', () =>
{
  const heard = [];
  const stopFirst = OnStudioEvent(StudioEventNames.layout, () =>
  {
    throw new Error('broken');
  });
  const stopSecond = OnStudioEvent(StudioEventNames.layout, () => heard.push('second'));
  EmitStudioEvent(StudioEventNames.layout);
  assert.deepEqual(heard, ['second']);
  stopSecond();
  EmitStudioEvent(StudioEventNames.layout);
  assert.deepEqual(heard, ['second']);
  stopFirst();
});

test('an unknown event name is refused', () =>
{
  assert.throws(() => OnStudioEvent('nope', () => {}));
  assert.throws(() => EmitStudioEvent('nope'));
});
