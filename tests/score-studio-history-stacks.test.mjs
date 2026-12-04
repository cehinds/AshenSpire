// A jump through history restores the target once and moves the skipped states between the two
// stacks, so Undo and Redo afterwards walk the same states as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JumpStacks } from '../tools/score-studio/studio/history/historyStacks.js';

test('undoing three moves the current and the skipped states onto the redo stack', () =>
{
  const undo = ['s0', 's1', 's2', 's3'];
  const redo = ['r1'];
  const target = JumpStacks({ source: undo, destination: redo, count: 3, current: 's4' });
  assert.equal(target, 's1');
  assert.deepEqual(undo, ['s0']);
  assert.deepEqual(redo, ['r1', 's4', 's3', 's2']);
});

test('redoing steps through the same states back', () =>
{
  const undo = ['s0'];
  const redo = ['r1', 's4', 's3', 's2'];
  const target = JumpStacks({ source: redo, destination: undo, count: 3, current: 's1' });
  assert.equal(target, 's4');
  assert.deepEqual(redo, ['r1']);
  assert.deepEqual(undo, ['s0', 's1', 's2', 's3']);
});

test('one step is the same as a single Undo or Redo', () =>
{
  const undo = ['a', 'b'];
  const redo = [];
  assert.equal(JumpStacks({ source: undo, destination: redo, count: 1, current: 'c' }), 'b');
  assert.deepEqual(undo, ['a']);
  assert.deepEqual(redo, ['c']);
});

test('a count past the stack is clamped, and an empty stack gives nothing', () =>
{
  const undo = ['a'];
  const redo = [];
  assert.equal(JumpStacks({ source: undo, destination: redo, count: 9, current: 'c' }), 'a');
  assert.deepEqual(redo, ['c']);
  assert.equal(JumpStacks({ source: [], destination: redo, count: 2, current: 'x' }), null);
  assert.deepEqual(redo, ['c']);
});
