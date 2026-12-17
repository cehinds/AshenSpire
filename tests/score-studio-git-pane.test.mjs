// The real Git pane module against a fake server: Refresh reaches the server whatever the
// visibility, becoming visible after load loads once, and a failed or slow read never leaves the
// buttons disabled for good.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { SetDeployFetch } from '../tools/score-studio/studio/deployClient.js';
import { Create } from '../tools/score-studio/studio/git/gitPane.js';

const CONFIG = { endpoints: { gitBranches: '/api/branches', gitFetch: '/api/fetch' } };
const BRANCHES = { ok: true, current: 'dev', branches: ['dev', 'feature/x'] };
const settle = async () =>
{
  for (let step = 0; step < 8; step += 1)
  {
    await Promise.resolve();
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
};

function fakeServer(overrides = {})
{
  const calls = [];
  SetDeployFetch(async (url) =>
  {
    calls.push(url);
    if (overrides[url])
    {
      return overrides[url]();
    }
    const body = url === '/tools/deploy-lists.json'
      ? CONFIG
      : BRANCHES;
    return { ok: true, status: 200, json: async () => body };
  });
  return calls;
}

function fakeObserver()
{
  const watchers = [];
  globalThis.IntersectionObserver = class
  {
    constructor(callback)
    {
      this.callback = callback;
      watchers.push(this);
    }

    observe() {}

    disconnect() {}
  };
  return {
    show: (isIntersecting) => watchers.forEach((watcher) => watcher.callback([{ isIntersecting }])),
  };
}

// withKitDom restores the globals when its callback returns, so an async body installs them again.
async function run(body)
{
  const { dom, win } = withKitDom((kitDom, kitWindow) => ({ dom: kitDom, win: kitWindow }));
  const saved = Object.fromEntries(Object.keys(win).map((key) => [key, globalThis[key]]));
  Object.assign(globalThis, win);
  const observer = fakeObserver();
  try
  {
    await body(dom, observer);
  }
  finally
  {
    SetDeployFetch(null);
    delete globalThis.IntersectionObserver;
    for (const [key, value] of Object.entries(saved))
    {
      if (value === undefined)
      {
        delete globalThis[key];
      }
      else
      {
        globalThis[key] = value;
      }
    }
  }
}

const branchCalls = (calls) => calls.filter((url) => url === '/api/branches').length;

test('Refresh reads the server even when the pane never reported itself visible', async () =>
{
  await run(async (dom) =>
  {
    const calls = fakeServer();
    const pane = Create();
    dom.document.body.append(pane);
    assert.equal(branchCalls(calls), 0, 'nothing is read before it is asked or shown');
    pane.querySelector('.git-refresh').click();
    await settle();
    assert.equal(branchCalls(calls), 1);
    assert.equal(pane.querySelectorAll('.git-row').length, 2);
    pane.Dispose();
  });
});

test('becoming the active tab after load reads the branches once', async () =>
{
  await run(async (dom, observer) =>
  {
    const calls = fakeServer();
    const pane = Create();
    dom.document.body.append(pane);
    observer.show(false);
    await settle();
    assert.equal(branchCalls(calls), 0);
    observer.show(true);
    observer.show(true);
    await settle();
    assert.equal(branchCalls(calls), 1);
    assert.equal(pane.querySelectorAll('.git-row').length, 2);
    pane.Dispose();
  });
});

test('while the first read is slow the pane says it is loading, then shows the branches', async () =>
{
  await run(async (dom, observer) =>
  {
    let release;
    fakeServer({
      '/api/branches': () => new Promise((resolve) =>
      {
        release = () => resolve({ ok: true, status: 200, json: async () => BRANCHES });
      }),
    });
    const pane = Create();
    dom.document.body.append(pane);
    observer.show(true);
    await settle();
    assert.equal(pane.querySelectorAll('.git-note').length, 1, 'a loading note');
    release();
    await settle();
    assert.equal(pane.querySelectorAll('.git-row').length, 2);
    assert.equal(pane.querySelectorAll('.git-note').length, 0);
    pane.Dispose();
  });
});

test('a read that fails leaves the buttons usable', async () =>
{
  await run(async (dom, observer) =>
  {
    fakeServer({
      '/api/branches': () =>
      {
        throw new Error('network');
      },
    });
    const pane = Create();
    dom.document.body.append(pane);
    observer.show(true);
    await settle();
    assert.equal(pane.querySelector('.git-refresh').disabled, false);
  });
});

test('the toolbar is one row of small Studio buttons, Refresh then Fetch, then the count', async () =>
{
  await run(async (dom, observer) =>
  {
    fakeServer();
    const pane = Create();
    dom.document.body.append(pane);
    observer.show(true);
    await settle();
    const toolbar = pane.querySelector('.git-toolbar');
    const kinds = toolbar.children.map((child) => child.getAttribute('data-key') ?? 'count');
    assert.deepEqual(kinds, ['refresh', 'fetch', 'count']);
    for (const button of toolbar.querySelectorAll('button'))
    {
      assert.ok(button.classList.contains('s-btn') && button.classList.contains('s-btn-sm'));
    }
    assert.match(toolbar.querySelector('.git-count').textContent, /2/);
    pane.Dispose();
  });
});
