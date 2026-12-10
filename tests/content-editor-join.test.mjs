// A joined section reads one record from several files and writes each edit back to the file it
// belongs to, leaving every other line of every file as it was. Cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-join.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { GetFieldValue, SetFieldWithMirrors } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { EntryTemplates } from '../tools/score-studio/contentEditor/entryTemplates.js';
import { CreateJoined } from '../tools/score-studio/contentEditor/joinedCreate.js';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { readFileSync as readText } from 'node:fs';
import { join } from 'node:path';

const INDENT = UI_CONFIG.sizes.jsonIndent;
const TEMPLATES_FILE = JSON.parse(readText(join(REPO_ROOT, EDITOR_CONFIG.templates.file)));
const NO_FIELD_SETS = {};

function memoryApi(files)
{
    return {
        ReadFile: async (path) => files[path],
        ListFolder: async (folder) => Object.keys(files)
            .filter((path) => path.startsWith(`${folder}/`))
            .map((path) => path.slice(folder.length + 1)),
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

test('a record lists the homes it has no data in, never counting an optional one', async () =>
{
    const { byKey } = await open();
    for (const [id, expected] of Object.entries(fixture.missing))
    {
        assert.deepEqual(byKey(id).MissingHomes(), expected, id);
    }
});

async function editAndSave(
    opened,
    id,
    path,
    value,
)
{
    const entry = opened.byKey(id);
    SetFieldWithMirrors(
        entry.Read(),
        fieldOf(path),
        value,
    );
    entry.ChangedFiles().forEach((changed) => opened.store.MarkChanged(changed));
    await opened.store.SaveAll();
}

test('a folder home is the record\'s own file, edited in place', async () =>
{
    const opened = await open();
    const { id, path, value, file, after } = fixture.folderEdit;
    await editAndSave(
        opened,
        id,
        path,
        value,
    );
    assert.deepEqual(JSON.parse(opened.files[file]), after);
    assert.equal(opened.files['pieces.csv'], fixture.files['pieces.csv']);
});

test('the first edit of a missing folder home creates its file, named by the key', async () =>
{
    const opened = await open();
    const { id, path, value, file, after } = fixture.folderCreate;
    await editAndSave(
        opened,
        id,
        path,
        value,
    );
    assert.deepEqual(JSON.parse(opened.files[file]), after);
});

test('a list home reads as a flag; the flag adds or removes the key', async () =>
{
    const opened = await open();
    const { off, on } = fixture.memberEdit;
    await editAndSave(
        opened,
        off.id,
        fixture.memberEdit.path,
        false,
    );
    assert.deepEqual(JSON.parse(opened.files['unlocks.json']).initial, off.after);
    await editAndSave(
        opened,
        on.id,
        fixture.memberEdit.path,
        true,
    );
    assert.deepEqual(JSON.parse(opened.files['unlocks.json']).initial, on.after);
});

function createWith(opened, templateId, id, values)
{
    return CreateJoined({
        section: fixture.section,
        store: opened.store,
        templates: new EntryTemplates(
            fixture.kind,
            TEMPLATES_FILE.messages,
            TEMPLATES_FILE.idPattern,
        ),
        entries: opened.entries,
        templateId,
        id,
        values,
    });
}

test('a new record writes the template\'s block into every home', async () =>
{
    const opened = await open();
    const made = fixture.create;
    const result = await createWith(
        opened,
        made.templateId,
        made.id,
        made.values,
    );
    assert.equal(result.key, made.key);
    assert.deepEqual(opened.store.DirtyPaths().sort(), made.dirty);
    await opened.store.SaveAll();
    const { files } = opened;
    assert.equal(files['pieces.csv'].split('\n').includes(made.csvRow), true);
    assert.deepEqual(JSON.parse(files['gear.json']).at(-1), made.gear);
    assert.deepEqual(JSON.parse(files['typed.json']).armour[made.key], made.typed);
    assert.equal(JSON.parse(files['groups.json']).items[made.id], made.group);
    assert.deepEqual(JSON.parse(files[made.sheetFile]), made.sheet);
    assert.deepEqual(JSON.parse(files['unlocks.json']).initial, made.starter);
});

test('a new id is refused when any home holds it, in any letter case', async () =>
{
    for (const clash of fixture.clashes)
    {
        const opened = await open();
        const result = await createWith(
            opened,
            fixture.create.templateId,
            clash.id,
            clash.values,
        );
        assert.equal(Boolean(result.problem), true, clash.why);
        assert.deepEqual(opened.store.DirtyPaths(), [], clash.why);
    }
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
