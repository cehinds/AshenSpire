import test from 'node:test';
import assert from 'node:assert/strict';
import { DuplicateCollectionRow, MoveCollectionRow } from '../tools/score-studio/contentEditor/collectionRows.js';

test('collection rows keep duplicate references and unknown fields through duplicate and reorder', () =>
{
    const rows = [{ enemies: ['hound', 'hound'], extra: { value: 4 } }, { id: 'other' }];
    DuplicateCollectionRow(rows, 0);
    rows[1].extra.value = 8;
    assert.equal(rows[0].extra.value, 4);
    MoveCollectionRow(rows, 1, 2);
    assert.deepEqual(rows[2], { enemies: ['hound', 'hound'], extra: { value: 8 } });
    MoveCollectionRow(rows, -1, 0);
    assert.equal(rows.length, 3);
});
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';

test('collection edit saves to a temporary file and retains untouched rows', async () =>
{
    const directory = await mkdtemp(join(tmpdir(), 'studio-collection-'));
    const path = join(directory, 'encounters.json');
    const original = '[\n  {"id":"first","enemies":["hound","hound"],"weight":1},\n  {"id":"untouched","extra":{"x":1}}\n]\n';
    try
    {
        await writeFile(path, original);
        const api = {
            ReadFile: () => readFile(path, 'utf8'),
            SaveFile: async (unused, text) => { await writeFile(path, text); return { ok: true }; },
        };
        const store = new ContentStore(api, 2, () => {});
        const rows = await store.Load(path);
        rows[0].weight = 2;
        store.MarkChanged(path);
        const result = await store.SaveAll();
        assert.deepEqual(result.refused, []);
        const saved = await readFile(path, 'utf8');
        assert.match(saved, /\{"id":"untouched","extra":\{"x":1\}\}/);
        assert.deepEqual(JSON.parse(saved)[0].enemies, ['hound', 'hound']);
        const reopened = new ContentStore(api, 2, () => {});
        const restored = await reopened.Load(path);
        assert.equal(restored[0].weight, 2);
        assert.deepEqual(restored[1].extra, { x: 1 });
    }
    finally
    {
        await rm(directory, { recursive: true, force: true });
    }
});


test('duplicate assigns a fresh id when the collection requires one', () =>
{
    const rows = [{ id: 'one' }, { id: 'oneCopy' }];
    DuplicateCollectionRow(rows, 0, 'id', 'Copy');
    assert.equal(rows[1].id, 'oneCopy2');
});
