// The Studio's deploy and git route client: config routes, JSON bodies, no throws when offline.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeleteLocalDeploy,
  GetBranches,
  GetLocalDeploy,
  PostLocalDeploy,
  PostPromote,
  PostSwitchBranch,
  SetDeployFetch,
} from '../tools/score-studio/studio/deployClient.js';

const CONFIG_URL = '/tools/deploy-lists.json';
const ROUTES = {
  endpoints: {
    localDeploy: '/studio/local-deploy',
    promoteDeploy: '/studio/promote-deploy',
    gitBranches: '/studio/git/branches',
    gitSwitch: '/studio/git/switch',
  },
};

function reply(status, body)
{
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function stubServer(handler)
{
  const calls = [];
  SetDeployFetch(async (url, init = {}) =>
  {
    calls.push({
      url,
      method: init.method,
      body: init.body,
    });
    return url === CONFIG_URL
      ? reply(200, ROUTES)
      : handler(url, init);
  });
  return calls;
}

test('GET local-deploy reads the route from the config and answers its data', async () =>
{
  const calls = stubServer(() => reply(200, {
    ok: true,
    active: true,
    summary: { listCount: 2 },
  }));
  const answer = await GetLocalDeploy();
  assert.equal(answer.ok, true);
  assert.equal(answer.data.summary.listCount, 2);
  assert.equal(calls[1].url, ROUTES.endpoints.localDeploy);
  assert.equal(calls[1].method, 'GET');
});

test('POST sends a JSON body and DELETE sends none', async () =>
{
  const calls = stubServer(() => reply(200, { ok: true }));
  await PostLocalDeploy({ lists: [] });
  await DeleteLocalDeploy();
  await PostPromote(['a']);
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].body, '{"lists":[]}');
  assert.equal(calls[2].method, 'DELETE');
  assert.equal(calls[2].body, undefined);
  assert.equal(calls[3].body, '{"listIds":["a"]}');
});

test('a 403 or 404 marks the server unavailable instead of throwing', async () =>
{
  stubServer(() => reply(403, {
    ok: false,
    error: 'Deploy tools need a local --editor-write server.',
  }));
  const forbidden = await GetLocalDeploy();
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.unavailable, true);
  assert.match(forbidden.error, /editor-write/);
  stubServer(() => reply(404, null));
  const missing = await GetBranches();
  assert.equal(missing.unavailable, true);
});

test('a server error keeps its message and is not marked unavailable', async () =>
{
  stubServer(() => reply(400, {
    ok: false,
    error: 'Build failed.',
  }));
  const answer = await PostSwitchBranch('dev');
  assert.equal(answer.ok, false);
  assert.equal(answer.unavailable, false);
  assert.equal(answer.error, 'Build failed.');
});

test('a missing config or a dead network is unavailable, never a throw', async () =>
{
  SetDeployFetch(async () => reply(404, null));
  assert.equal((await GetLocalDeploy()).unavailable, true);
  SetDeployFetch(async (url) =>
  {
    if (url === CONFIG_URL)
    {
      return reply(200, ROUTES);
    }
    throw new TypeError('offline');
  });
  const offline = await GetLocalDeploy();
  assert.equal(offline.ok, false);
  assert.equal(offline.unavailable, true);
  SetDeployFetch(null);
});
