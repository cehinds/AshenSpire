// The Git pane reads the server only when it is shown or its Refresh button is pressed, one
// request at a time; its buttons are disabled while a request runs and focus survives a redraw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { CreateGitRefresher } from '../tools/score-studio/studio/git/gitRefresher.js';
import { BuildGitList, FocusGitKey, GitFocusKey } from '../tools/score-studio/studio/git/gitList.js';

function setup()
{
  const calls = { load: 0, renders: [] };
  const pending = [];
  const refresher = CreateGitRefresher({
    load: () =>
    {
      calls.load += 1;
      return new Promise((resolve) => pending.push(resolve));
    },
    render: (state) => calls.renders.push({ ...state }),
  });
  return { calls, pending, refresher };
}

const state = { branches: ['dev'], current: 'dev', unavailable: false };

test('a hidden pane does not read the server; showing it does', async () =>
{
  const { calls, pending, refresher } = setup();
  refresher.Request();
  assert.equal(calls.load, 0);
  refresher.SetVisible(true);
  assert.equal(calls.load, 1);
  pending[0](state);
  await Promise.resolve();
  await Promise.resolve();
  refresher.SetVisible(false);
  refresher.Request();
  assert.equal(calls.load, 1, 'hidden again: no read');
});

test('one request at a time: a second press while busy is ignored', async () =>
{
  const { calls, pending, refresher } = setup();
  refresher.SetVisible(true);
  refresher.Request();
  refresher.Request();
  assert.equal(calls.load, 1);
  pending[0](state);
  await Promise.resolve();
  await Promise.resolve();
  refresher.Request();
  assert.equal(calls.load, 2, 'free again once the first finished');
});

test('the pane is drawn busy while a request runs, then with the answer', async () =>
{
  const { calls, pending, refresher } = setup();
  refresher.SetVisible(true);
  assert.equal(calls.renders.at(-1).busy, true);
  pending[0](state);
  await Promise.resolve();
  await Promise.resolve();
  const last = calls.renders.at(-1);
  assert.equal(last.busy, false);
  assert.deepEqual(last.branches, ['dev']);
});

test('the list has a Refresh button, and every button is disabled while busy', () =>
{
  withKitDom((dom) =>
  {
    const build = (busy) => BuildGitList({
      document: dom.document,
      text: (key) => key,
      state: { ...state, busy },
      onSwitch: () => {},
      onFetch: () => {},
      onRefresh: () => {},
    });
    const idle = build(false);
    assert.equal(idle.querySelectorAll('.git-refresh').length, 1);
    assert.equal(idle.querySelectorAll('button').filter((button) => button.disabled).length, 0);
    const busy = build(true);
    const buttons = busy.querySelectorAll('button');
    assert.ok(buttons.length >= 3);
    assert.equal(buttons.every((button) => button.disabled), true);
  });
});

test('the pressed control is found again after a redraw by its key', () =>
{
  withKitDom((dom) =>
  {
    const build = () => BuildGitList({
      document: dom.document,
      text: (key) => key,
      state: { branches: ['dev', 'x'], current: 'dev', unavailable: false, busy: false },
      onSwitch: () => {},
      onFetch: () => {},
      onRefresh: () => {},
    });
    const before = build();
    const fetchButton = before.querySelector('.git-fetch');
    assert.equal(GitFocusKey(fetchButton), 'fetch');
    const after = build();
    let focused = null;
    after.querySelector('.git-fetch').focus = () =>
    {
      focused = 'fetch';
    };
    FocusGitKey(after, 'fetch');
    assert.equal(focused, 'fetch');
  });
});

test('Refresh reads even when hidden, and a read that throws frees the buttons', async () =>
{
  const calls = { load: 0, renders: [] };
  const refresher = CreateGitRefresher({
    load: async () =>
    {
      calls.load += 1;
      throw new Error('down');
    },
    render: (value) => calls.renders.push({ ...value }),
  });
  refresher.Refresh();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(calls.load, 1);
  const last = calls.renders.at(-1);
  assert.equal(last.busy, false);
  assert.equal(last.unavailable, true);
});
