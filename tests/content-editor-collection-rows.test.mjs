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
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

test('object collection rows expose labeled expandable fields and preserve draft writes', () =>
{
    const restore = installDom();
    try
    {
        const rows = [{ id: 'encounter-one', weight: 2, extra: { keep: true } }, { id: 'two' }];
        const field = {
            collectionActions: true,
            fields: [
                { path: 'id', label: 'Id', type: 'text' },
                { path: 'weight', label: 'Weight', type: 'number' },
            ],
        };
        let written;
        const context = {
            path: 'encounters',
            slots: { Add() {} },
            onChange: next => { written = next; },
            refresh() {},
        };
        const renderer = CreateFieldRenderers(UI_CONFIG).objects;
        const control = renderer.Control(field, rows, context);
        const first = control.children[0];
        assert.equal(first.tagName, 'DETAILS');
        assert.equal(first.open, true);
        assert.equal(control.children[1].open, false);
        assert.equal(first.draggable, undefined);
        const [summary, fields] = first.children;
        assert.equal(summary.children[0].textContent, 'encounter-one');
        assert.equal(fields.children[1].children[0].textContent, 'Weight');
        const input = fields.children[1].children[1];
        input.value = '5';
        input.dispatchEvent({ type: 'input' });
        assert.equal(written[0].weight, 5);
        assert.deepEqual(written[0].extra, { keep: true });
        assert.equal(written[1].id, 'two');
    }
    finally
    {
        restore();
    }
});
