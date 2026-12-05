import test from 'node:test';
import assert from 'node:assert/strict';
import { CreateLazyRenderer } from '../tools/score-studio/studio/kit/lazyRender.js';

function fakeObserverFactory()
{
  const state = { callback: null, watched: new Set(), created: 0, disconnected: 0 };
  const factory = (callback) =>
  {
    state.callback = callback;
    state.created += 1;
    return {
      observe: node => state.watched.add(node),
      unobserve: node => state.watched.delete(node),
      disconnect: () =>
      {
        state.watched.clear();
        state.disconnected += 1;
      },
    };
  };
  return { state, factory };
}

test('a node renders once, only when it scrolls into view', () =>
{
  const { state, factory } = fakeObserverFactory();
  const lazy = CreateLazyRenderer(factory);
  const node = {};
  const drawn = [];
  lazy.Watch(node, () => drawn.push('a'));
  assert.deepEqual(drawn, []);
  state.callback([{ target: node, isIntersecting: false }]);
  assert.deepEqual(drawn, []);
  state.callback([{ target: node, isIntersecting: true }]);
  state.callback([{ target: node, isIntersecting: true }]);
  assert.deepEqual(drawn, ['a']);
  assert.equal(state.watched.has(node), false);
});

test('every watched node shares one observer', () =>
{
  const { state, factory } = fakeObserverFactory();
  const lazy = CreateLazyRenderer(factory);
  lazy.Watch({}, () => {});
  lazy.Watch({}, () => {});
  assert.equal(state.created, 1);
});

test('Reset drops pending nodes without drawing them', () =>
{
  const { state, factory } = fakeObserverFactory();
  const lazy = CreateLazyRenderer(factory);
  const node = {};
  const drawn = [];
  lazy.Watch(node, () => drawn.push('late'));
  lazy.Reset();
  assert.equal(state.disconnected, 1);
  state.callback?.([{ target: node, isIntersecting: true }]);
  assert.deepEqual(drawn, []);
});

test('without an observer support a node draws at once', () =>
{
  const lazy = CreateLazyRenderer(null);
  const drawn = [];
  lazy.Watch({}, () => drawn.push('now'));
  assert.deepEqual(drawn, ['now']);
});

test('ForgetWithin drops only the pending nodes inside the root', () =>
{
  const { state, factory } = fakeObserverFactory();
  const lazy = CreateLazyRenderer(factory);
  const inside = { name: 'inside' };
  const outside = { name: 'outside' };
  const root = { contains: node => node === inside };
  const drawn = [];
  lazy.Watch(inside, () => drawn.push(inside.name));
  lazy.Watch(outside, () => drawn.push(outside.name));
  lazy.ForgetWithin(root);
  assert.equal(state.watched.has(inside), false);
  assert.equal(state.watched.has(outside), true);
  state.callback([
    { target: inside, isIntersecting: true },
    { target: outside, isIntersecting: true },
  ]);
  assert.deepEqual(drawn, [outside.name]);
});

test('ForgetDetached drops only the pending nodes no longer in the page', () =>
{
  const { state, factory } = fakeObserverFactory();
  const lazy = CreateLazyRenderer(factory);
  const shown = { isConnected: true };
  const thrownAway = { isConnected: false };
  lazy.Watch(shown, () => {});
  lazy.Watch(thrownAway, () => {});
  lazy.ForgetDetached();
  assert.equal(state.watched.has(shown), true);
  assert.equal(state.watched.has(thrownAway), false);
});
