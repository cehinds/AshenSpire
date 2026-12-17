// With the editor server running, a drafted file is checked against the disk text the draft was
// taken from; a file that is not drafted keeps the base the store sends.
// Cases come from tests/fixtures/studio-draft-conflicts.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ConflictChoice } from '../tools/score-studio/contentEditor/conflictDialog.js';
import { DraftedContentApi } from '../tools/score-studio/contentEditor/offlineContentApi.js';

const HERE = import.meta.url;
const readJson = path => JSON.parse(readFileSync(fileURLToPath(new URL(path, HERE)), 'utf8'));
const fixture = readJson('./fixtures/studio-draft-conflicts.json');
const apiConfig = readJson('../tools/score-studio/contentEditor/contentApi.json');

function sentBaseHash(drafts, path, baseText)
{
  const api = new DraftedContentApi(apiConfig, drafts);
  let sent = null;
  globalThis.fetch = async (url, options = {}) =>
  {
    sent = JSON.parse(options.body ?? '{}');
    return { ok: true, json: async () => ({ ok: true }) };
  };
  return api.SaveFile(path, fixture.draftText, baseText).then(() => ({
    sent,
    expected: api.Hash(baseText),
  }));
}

test('a drafted file is checked against the text the draft was taken from', async () =>
{
  const drafts = {
    Has: path => path === fixture.path,
    Base: () => fixture.baseTextOfDraft,
    Remove: () => {},
  };
  const { sent, expected } = await sentBaseHash(drafts, fixture.path, fixture.storeBaseText);
  assert.equal(sent.baseHash, await new DraftedContentApi(apiConfig, drafts).Hash(fixture.baseTextOfDraft));
  assert.notEqual(sent.baseHash, await expected);
});

test('a file that is not drafted keeps the base the store sends', async () =>
{
  const drafts = {
    Has: () => false,
    Base: () => undefined,
    Remove: () => {},
  };
  const { sent, expected } = await sentBaseHash(drafts, fixture.otherPath, fixture.storeBaseText);
  assert.equal(sent.baseHash, await expected);
});

// A server whose file is fixture.diskNow: a save whose base hash is not that text is stale.
function staleServer()
{
  const puts = [];
  globalThis.fetch = async (url, options = {}) =>
  {
    if (options.method !== 'PUT')
    {
      return { ok: true, json: async () => ({ text: fixture.diskNow }) };
    }
    const body = JSON.parse(options.body);
    puts.push(body);
    const probe = new DraftedContentApi(apiConfig, {});
    const current = await probe.Hash(fixture.diskNow);
    return body.baseHash === current
      ? { ok: true, json: async () => ({ ok: true }) }
      : { ok: false, json: async () => ({ error: 'changed', stale: true }) };
  };
  return puts;
}

function draftedApi(choice)
{
  const removed = [];
  const drafts = {
    Has: path => path === fixture.path && !removed.includes(path),
    Read: () => fixture.draftText,
    Base: () => fixture.baseTextOfDraft,
    Remove: path => removed.push(path),
  };
  return {
    removed,
    api: new DraftedContentApi(apiConfig, drafts, async () => choice),
  };
}

test('Keep mine overwrites the changed file on purpose and drops the draft', async () =>
{
  const puts = staleServer();
  const { api, removed } = draftedApi(ConflictChoice.keep);
  await api.SaveFile(fixture.path, fixture.draftText, fixture.storeBaseText);
  assert.equal(puts.length, 2);
  assert.equal(puts[1].text, fixture.draftText);
  assert.deepEqual(removed, [fixture.path]);
});

test("Use the game's drops the draft and reports the file changed so it is reread", async () =>
{
  const puts = staleServer();
  const { api, removed } = draftedApi(ConflictChoice.useGame);
  await assert.rejects(
    api.SaveFile(fixture.path, fixture.draftText, fixture.storeBaseText),
    error => error.stale === true,
  );
  assert.equal(puts.length, 1);
  assert.deepEqual(removed, [fixture.path]);
});

test('Cancel leaves the draft and the file marked changed', async () =>
{
  const puts = staleServer();
  const { api, removed } = draftedApi(ConflictChoice.cancel);
  await assert.rejects(
    api.SaveFile(fixture.path, fixture.draftText, fixture.storeBaseText),
    error => error.keepsDraft === true && !error.stale,
  );
  assert.equal(puts.length, 1);
  assert.deepEqual(removed, []);
});

test('a cancelled conflict keeps the open file changed instead of rereading it clean', async () =>
{
  const { OpenFileStore } = await import('../tools/score-studio/contentEditor/openFileStore.js');
  const api = {
    ReadFile: async () => fixture.draftText,
    SaveFile: async () =>
    {
      throw Object.assign(new Error('changed'), { keepsDraft: true });
    },
  };
  const file = new OpenFileStore(fixture.path, api, 2, () => {});
  const value = await file.Load();
  value.v = 5;
  file.MarkChanged();
  const result = await file.Save();
  assert.equal(result.saved, false);
  assert.equal(result.refused, 'changed');
  assert.equal(file.dirty, true);
});

test('Keep mine asks again when the file changes once more, and Cancel then keeps the draft', async () =>
{
  const puts = [];
  let diskText = fixture.diskNow;
  globalThis.fetch = async (url, options = {}) =>
  {
    if (options.method !== 'PUT')
    {
      return { ok: true, json: async () => ({ text: diskText }) };
    }
    const body = JSON.parse(options.body);
    puts.push(body);
    const probe = new DraftedContentApi(apiConfig, {});
    const current = await probe.Hash(diskText);
    // A third disk edit lands right after the first retry reads the file.
    if (puts.length === 2)
    {
      diskText = fixture.diskThird;
    }
    return body.baseHash === current
      && puts.length !== 2
      ? { ok: true, json: async () => ({ ok: true }) }
      : { ok: false, json: async () => ({ error: 'changed', stale: true }) };
  };
  const answers = [ConflictChoice.keep, ConflictChoice.cancel];
  const removed = [];
  const drafts = {
    Has: path => path === fixture.path,
    Read: () => fixture.draftText,
    Base: () => fixture.baseTextOfDraft,
    Remove: path => removed.push(path),
  };
  const asked = [];
  const api = new DraftedContentApi(apiConfig, drafts, async path =>
  {
    asked.push(path);
    return answers.shift();
  });
  await assert.rejects(
    api.SaveFile(fixture.path, fixture.draftText, fixture.storeBaseText),
    error => error.keepsDraft === true && !error.stale,
  );
  assert.equal(asked.length, 2);
  assert.deepEqual(removed, []);
});
