// With the editor server running, a drafted file is checked against the disk text the draft was
// taken from; a file that is not drafted keeps the base the store sends.
// Cases come from tests/fixtures/studio-draft-conflicts.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
