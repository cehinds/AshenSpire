// Current-entry saves retain unrelated drafts and use the existing guarded backend write.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { SaveContentFile } from '../tools/content-editor-files.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';

const PATH = 'games/ashenspire/packs/core/rewards.json';
const section = { file: PATH, entries: [{ path: 'eligibility', label: 'Eligibility' },
    { path: 'rankUp', label: 'Rank up' }], fields: [] };

test('saving one rules entry writes only its branch and retains the other draft', async () =>
{
    const root = mkdtempSync(join(tmpdir(), 'studio-entry-save-'));
    mkdirSync(dirname(join(root, PATH)), { recursive: true });
    writeFileSync(join(root, PATH), JSON.stringify({ eligibility: { playableOnly: true },
        rankUp: { bonusPickPct: 25 }, untouched: 'preserved' }));
    const api = { ReadFile: async path => readFileSync(join(root, path), 'utf8'),
        SaveFile: async (path, text, base) => SaveContentFile(root, path, text, TextHash(base)) };
    const store = new ContentStore(api, 2, () => {});
    const [eligibility, rank] = await LoadEntries(section, {}, store);
    eligibility.Write({ playableOnly: false });
    rank.Write({ bonusPickPct: 30 });
    const result = await store.File(PATH).SaveSnapshot(eligibility.SavedRoot);
    assert.equal(result.saved, true);
    const disk = JSON.parse(readFileSync(join(root, PATH), 'utf8'));
    assert.deepEqual(disk, { eligibility: { playableOnly: false }, rankUp: { bonusPickPct: 25 },
        untouched: 'preserved' });
    assert.equal(rank.Read().bonusPickPct, 30);
    assert.equal(store.File(PATH).dirty, true);
    await store.File(PATH).SaveSnapshot(rank.SavedRoot);
    assert.equal(store.File(PATH).dirty, false);
});

test('array entry save finds the original identity and preserves another pending edit', async () =>
{
    const store = new ContentStore({ SaveFile: async () => ({}) }, 2, () => {});
    const file = store.File(PATH);
    file.Reset(JSON.stringify([{ id: 'a', value: 1 }, { id: 'b', value: 2 }]));
    const entries = await LoadEntries({ file: PATH, keyField: 'id',
        entries: [{ each: '' }], fields: [] }, {}, store);
    entries[0].Write({ id: 'a', value: 10 });
    entries[1].Write({ id: 'b', value: 20 });
    await file.SaveSnapshot(entries[0].SavedRoot);
    assert.deepEqual(file.SavedValue(), [{ id: 'a', value: 10 }, { id: 'b', value: 2 }]);
    assert.equal(file.dirty, true);
});

test('refused partial saves keep all pending drafts intact', async () =>
{
    const error = Object.assign(new Error('conflict'), { stale: true });
    const store = new ContentStore({ SaveFile: async () => { throw error; } }, 2, () => {});
    const file = store.File(PATH);
    file.Reset(JSON.stringify({ eligibility: {}, rankUp: {} }));
    const [entry] = await LoadEntries(section, {}, store);
    entry.Write({ playableOnly: false });
    const result = await file.SaveSnapshot(entry.SavedRoot);
    assert.equal(result.refused, 'conflict');
    assert.deepEqual(entry.Read(), { playableOnly: false });
    assert.equal(file.dirty, true);
});

test('a shared-root section saves only its configured fields', async () =>
{
    const store = new ContentStore({ SaveFile: async () => ({}) }, 2, () => {});
    const file = store.File(PATH);
    file.Reset(JSON.stringify({ offerCount: 3, eligibility: { playableOnly: true } }));
    const [entry] = await LoadEntries({ file: PATH, saveFieldsOnly: true,
        entries: [{ path: '', label: 'Offers' }], fields: [{ path: 'offerCount' }] }, {}, store);
    file.value.offerCount = 4;
    file.value.eligibility.playableOnly = false;
    file.MarkChanged();
    await file.SaveSnapshot(entry.SavedRoot);
    assert.deepEqual(file.SavedValue(), { offerCount: 4, eligibility: { playableOnly: true } });
    assert.equal(file.dirty, true);
});
