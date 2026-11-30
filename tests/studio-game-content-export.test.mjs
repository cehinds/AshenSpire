// Save and Export write the drafted Game rules files: to the server when it answers (the draft is
// then dropped), else as one download. Cases come from tests/fixtures/studio-game-content-export.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-game-content-export.json', import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
const downloads = [];
await import('../tools/score-studio/studio/cardEdit.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { ExportGameContent } = await import('../tools/score-studio/studio/gameContentExport.js');

// The page's document is stubbed only now, after the modules that read it at import.
globalThis.document = {
  createElement: () => ({
    click()
    {
      downloads.push(this.download);
    },
  }),
  getElementById: () => ({
    classList: { add() {}, remove() {}, toggle() {} },
    append() {},
    appendChild() {},
    style: {},
    setAttribute() {},
  }),
  addEventListener: () => {},
  visibilityState: 'visible',
};
globalThis.URL.createObjectURL ??= () => 'blob:test';
globalThis.URL.revokeObjectURL ??= () => {};

function draftOneFile()
{
  state.gameContent = { [fixture.path]: fixture.draftText };
  state.gameContentBases = { [fixture.path]: fixture.baseText };
}

test('with the server answering, the file is written and the draft dropped', async () =>
{
  draftOneFile();
  const puts = [];
  globalThis.fetch = async (url, options = {}) =>
  {
    if (options.method === 'PUT')
    {
      puts.push(JSON.parse(options.body));
    }
    return { ok: true, json: async () => ({ ok: true, files: [] }) };
  };
  assert.equal(await ExportGameContent(), 1);
  assert.equal(puts.length, 1);
  assert.equal(puts[0].text, fixture.draftText);
  assert.deepEqual(state.gameContent, {});
});

test('without the server, one file is downloaded and the draft stays', async () =>
{
  draftOneFile();
  downloads.length = 0;
  globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
  assert.equal(await ExportGameContent(), 1);
  assert.deepEqual(downloads, [fixture.downloadName]);
  assert.equal(state.gameContent[fixture.path], fixture.draftText);
});
