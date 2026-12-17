import test from 'node:test';
import assert from 'node:assert/strict';
import { CreateCoalescedRender } from '../tools/score-studio/studio/kit/coalescedRender.js';

function manualScheduler()
{
  const queue = [];
  return {
    schedule: task => queue.push(task),
    flush: () => queue.splice(0).forEach(task => task()),
  };
}

test('many requests before the flush draw once', () =>
{
  const scheduler = manualScheduler();
  const drawn = [];
  const coalesced = CreateCoalescedRender(() => drawn.push('draw'), scheduler.schedule);
  coalesced.Request();
  coalesced.Request();
  coalesced.Request();
  scheduler.flush();
  assert.deepEqual(drawn, ['draw']);
});

test('a direct draw satisfies the pending request', () =>
{
  const scheduler = manualScheduler();
  const drawn = [];
  const coalesced = CreateCoalescedRender(() => drawn.push('draw'), scheduler.schedule);
  coalesced.Request();
  coalesced.Run();
  scheduler.flush();
  assert.deepEqual(drawn, ['draw']);
});

test('a request made while drawing is ignored, so a render cannot loop', () =>
{
  const scheduler = manualScheduler();
  let draws = 0;
  const coalesced = CreateCoalescedRender(() =>
  {
    draws += 1;
    coalesced.Request();
  }, scheduler.schedule);
  coalesced.Run();
  scheduler.flush();
  assert.equal(draws, 1);
});

test('a request after a draw draws again', () =>
{
  const scheduler = manualScheduler();
  let draws = 0;
  const coalesced = CreateCoalescedRender(() => { draws += 1; }, scheduler.schedule);
  coalesced.Run();
  coalesced.Request();
  scheduler.flush();
  assert.equal(draws, 2);
});
