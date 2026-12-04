// Promote writes the server's deployed snapshot, so the flow redeploys the lists the confirmation
// showed first; an edit made after the last deploy must reach the repo, not the old snapshot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PromoteWithCurrentLists } from '../tools/score-studio/studio/deployPromoteFlow.js';

const CHOSEN = ['deck-1'];
const OLD_MANIFEST = { lists: [{ id: 'deck-1', name: 'Old', entries: ['a'] }] };
const EDITED_MANIFEST = { lists: [{ id: 'deck-1', name: 'Edited', entries: ['a', 'b'] }] };

function stubServer({ deployOk = true } = {})
{
  const calls = [];
  let snapshot = OLD_MANIFEST;
  return {
    calls,
    snapshotAtPromote: () => calls.find(call => call.name === 'promote').snapshot,
    postDeploy: async (manifest) =>
    {
      calls.push({ name: 'deploy' });
      if (deployOk)
      {
        snapshot = manifest;
      }
      return deployOk ? { ok: true, data: {} } : { ok: false, error: 'down' };
    },
    postPromote: async (ids) =>
    {
      calls.push({ name: 'promote', ids, snapshot });
      return { ok: true, data: {} };
    },
  };
}

test('lists edited since the deploy are redeployed, so promote writes the edits', async () =>
{
  const server = stubServer();
  const answer = await PromoteWithCurrentLists({ manifest: EDITED_MANIFEST, chosen: CHOSEN, ...server });
  assert.equal(answer.ok, true);
  assert.deepEqual(server.calls.map(call => call.name), ['deploy', 'promote']);
  assert.equal(server.snapshotAtPromote(), EDITED_MANIFEST);
});

test('unchanged lists promote the same snapshot the confirmation showed', async () =>
{
  const server = stubServer();
  await PromoteWithCurrentLists({ manifest: OLD_MANIFEST, chosen: CHOSEN, ...server });
  assert.equal(server.snapshotAtPromote(), OLD_MANIFEST);
});

test('a failed redeploy stops before promoting and returns the failure', async () =>
{
  const server = stubServer({ deployOk: false });
  const answer = await PromoteWithCurrentLists({ manifest: EDITED_MANIFEST, chosen: CHOSEN, ...server });
  assert.equal(answer.ok, false);
  assert.deepEqual(server.calls.map(call => call.name), ['deploy']);
});
