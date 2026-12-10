// A joined section reads one record from several files and writes each edit back to the file it
// belongs to, leaving every other line of every file as it was. Cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-join.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { GetFieldValue, SetFieldWithMirrors } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';

const INDENT = UI_CONFIG.sizes.jsonIndent;
const NO_FIELD_SETS = {};

function memoryApi(files)
{
    return {
        ReadFile: async (path) => files[path],
        SaveFile: async (path, text) =>
        {
            files[path] = text;
            return { path };
        },
    };
}

async function open()
{
    const files = structuredClone(fixture.files);
    const store = new ContentStore(memoryApi(files), INDENT, () => {});
    const entries = await LoadEntries(fixture.section, NO_FIELD_SETS, store);
    const byKey = (key) => entries.find((entry) => entry.key === key);
    return { files, store, entries, byKey };
}

function fieldOf(path)
{
    return fixture.section.fields.find((field) => field.path === path);
}

test('every primary row is a record, named by the id template', async () =>
{
    const { entries } = await open();
    assert.deepEqual(entries.map((entry) => entry.key), fixture.ids);
});

test('a record reads each home through its own prefix', async () =>
{
    const { byKey } = await open();
    for (const [id, paths] of Object.entries(fixture.reads))
    {
        for (const [path, expected] of Object.entries(paths))
        {
            const found = GetFieldValue(byKey(id).Read(), path);
            assert.deepEqual(found ?? null, expected, `${id} ${path}`);
        }
    }
    assert.equal(byKey(fixture.ids[0]).Label(), fixture.reads[fixture.ids[0]]['piece.name']);
});

test('an edit with a mirror writes both homes and nothing else', async () =>
{
    const { files, store, byKey } = await open();
    const { id, field, value, changedFiles, csvAfter } = fixture.edit;
    const entry = byKey(id);
    SetFieldWithMirrors(
        entry.Read(),
        entry.fields.find((candidate) => candidate.path === field),
        value,
    );
    entry.ChangedFiles().forEach((file) => store.MarkChanged(file));
    assert.deepEqual(store.DirtyPaths().sort(), [...changedFiles].sort());
    await store.SaveAll();
    assert.equal(files['pieces.csv'], csvAfter);
    assert.equal(JSON.parse(files['gear.json'])[0].range, value);
    assert.equal(files['typed.json'], fixture.files['typed.json']);
    assert.equal(files['groups.json'], fixture.files['groups.json']);
});

test('a home the record has no data in yet is made by the first edit', async () =>
{
    const { files, store, byKey } = await open();
    const { id, path, value, typedAfter } = fixture.lazyEdit;
    const entry = byKey(id);
    SetFieldWithMirrors(
        entry.Read(),
        fieldOf(path),
        value,
    );
    entry.ChangedFiles().forEach((file) => store.MarkChanged(file));
    await store.SaveAll();
    assert.deepEqual(JSON.parse(files['typed.json']), typedAfter);
});

test('an id-to-word home reads and writes as one value', async () =>
{
    const { files, store, byKey } = await open();
    const { id, path, value, groupsAfter } = fixture.scalarEdit;
    const entry = byKey(id);
    SetFieldWithMirrors(
        entry.Read(),
        fieldOf(path),
        value,
    );
    entry.ChangedFiles().forEach((file) => store.MarkChanged(file));
    await store.SaveAll();
    assert.deepEqual(JSON.parse(files['groups.json']), groupsAfter);
});

test('removing a record takes its row and keys out of every home', async () =>
{
    const { files, store, byKey } = await open();
    const entry = byKey(fixture.ids[0]);
    entry.Remove();
    await store.SaveAll();
    assert.equal(files['pieces.csv'].includes('Alpha,'), false);
    assert.deepEqual(JSON.parse(files['gear.json']), []);
    assert.deepEqual(JSON.parse(files['typed.json']).armour, {});
    assert.deepEqual(JSON.parse(files['groups.json']).items, {});
});
