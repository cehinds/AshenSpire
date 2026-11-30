// Game rules files drafted without the editor server count as unsaved edits, show in the discard
// summary, and are written to the game then dropped when the server is running.
// Cases come from tests/fixtures/studio-game-content-drafts.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-game-content-drafts.json', import.meta.url));
const API_PATH = fileURLToPath(new URL('../tools/score-studio/contentEditor/contentApi.json', import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const apiConfig = JSON.parse(readFileSync(API_PATH, 'utf8'));
const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
await import('../tools/score-studio/studio/cardEdit.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { HasUnshippedEdits, GameContentCount } = await import('../tools/score-studio/studio/history.js');
const { DraftedContentApi } = await import('../tools/score-studio/contentEditor/offlineContentApi.js');

test('a drafted Game rules file is an unshipped edit', () =>
{
  state.artLayers = state.repoArtLayers;
  state.itemArtLayers = state.repoItemArtLayers;
  state.gameContent = {};
  const before = HasUnshippedEdits();
  state.gameContent = { [fixture.path]: fixture.draftText };
  assert.equal(GameContentCount(), 1);
  assert.equal(HasUnshippedEdits(), true);
  assert.equal(before, false);
  state.gameContent = {};
});

test('with the server running a save writes the drafted file then drops the draft', async () =>
{
  const drafts = new Map([[fixture.path, fixture.draftText]]);
  const api = new DraftedContentApi(apiConfig, {
    Has: path => drafts.has(path),
    Read: path => drafts.get(path),
    Base: () => fixture.diskText,
    Remove: path => drafts.delete(path),
    Paths: () => [...drafts.keys()],
  });
  const sent = [];
  globalThis.fetch = async (url, options = {}) =>
  {
    if (options.method === 'PUT')
    {
      sent.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ ok: true }) };
    }
    return { ok: true, json: async () => ({ text: fixture.diskText }) };
  };
  assert.equal(await api.ReadFile(fixture.path), fixture.draftText);
  await api.SaveFile(fixture.path, fixture.draftText, fixture.draftText);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, fixture.draftText);
  assert.equal(drafts.has(fixture.path), false);
});

test('a drafted file the game no longer has is skipped and the rest are adopted', async () =>
{
  const { AdoptDrafts } = await import('../tools/score-studio/contentEditor/adoptDrafts.js');
  const loaded = [];
  const skipped = [];
  const adopted = await AdoptDrafts({
    store: {
      Load: async path =>
      {
        if (path === fixture.missingPath)
        {
          throw Object.assign(new Error('gone'), { status: 404 });
        }
        if (path === fixture.brokenPath)
        {
          throw Object.assign(new Error('server error'), { status: 500 });
        }
        loaded.push(path);
      },
      MarkChanged: () => {},
    },
    paths: [fixture.missingPath, fixture.brokenPath, fixture.path],
    onSkipped: (path, error, isMissing) => skipped.push([path, isMissing]),
  });
  assert.deepEqual(adopted, [fixture.path]);
  assert.deepEqual(skipped, [[fixture.missingPath, true], [fixture.brokenPath, false]]);
});
