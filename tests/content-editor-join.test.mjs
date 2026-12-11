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
const FILE_NAMES = fixture.fileNames;
const WORDS = fixture.words;

function memoryApi(files)
{
    return {
        ReadFile: async (path) => files[path],
        ListFolder: async (folder) => Object.keys(files)
            .filter((path) => path.startsWith(`${folder}${WORDS.folderSeparator}`))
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

test(fixture.titles.primary, async () =>
{
    const { entries } = await open();
    assert.deepEqual(entries.map((entry) => entry.key), fixture.ids);
});

test(fixture.titles.reads, async () =>
{
    const { byKey } = await open();
    for (const [id, paths] of Object.entries(fixture.reads))
    {
        for (const [path, expected] of Object.entries(paths))
        {
            const found = GetFieldValue(byKey(id).Read(), path);
            assert.deepEqual(found ?? null, expected, [id, path].join(WORDS.space));
        }
    }
    assert.equal(byKey(fixture.ids[0]).Label(), fixture.reads[fixture.ids[0]][WORDS.labelPath]);
});

test(fixture.titles.mirror, async () =>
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
    assert.equal(files[FILE_NAMES.pieces], csvAfter);
    assert.equal(JSON.parse(files[FILE_NAMES.gear])[0][WORDS.gearField], value);
    assert.equal(files[FILE_NAMES.typed], fixture.files[FILE_NAMES.typed]);
    assert.equal(files[FILE_NAMES.groups], fixture.files[FILE_NAMES.groups]);
});

test(fixture.titles.lazy, async () =>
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
    assert.deepEqual(JSON.parse(files[FILE_NAMES.typed]), typedAfter);
});

test(fixture.titles.scalar, async () =>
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
    assert.deepEqual(JSON.parse(files[FILE_NAMES.groups]), groupsAfter);
});

test(fixture.titles.missing, async () =>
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

test(fixture.titles.folder, async () =>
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
    assert.equal(opened.files[FILE_NAMES.pieces], fixture.files[FILE_NAMES.pieces]);
});

test(fixture.titles.folderCreate, async () =>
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

test(fixture.titles.member, async () =>
{
    const opened = await open();
    const { off, on } = fixture.memberEdit;
    await editAndSave(
        opened,
        off.id,
        fixture.memberEdit.path,
        false,
    );
    assert.deepEqual(JSON.parse(opened.files[FILE_NAMES.unlocks])[WORDS.initial], off.after);
    await editAndSave(
        opened,
        on.id,
        fixture.memberEdit.path,
        true,
    );
    assert.deepEqual(JSON.parse(opened.files[FILE_NAMES.unlocks])[WORDS.initial], on.after);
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

test(fixture.titles.create, async () =>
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
    assert.equal(files[FILE_NAMES.pieces].split(WORDS.lineEnd).includes(made.csvRow), true);
    assert.deepEqual(JSON.parse(files[FILE_NAMES.gear]).at(-1), made.gear);
    assert.deepEqual(JSON.parse(files[FILE_NAMES.typed])[WORDS.armour][made.key], made.typed);
    assert.equal(JSON.parse(files[FILE_NAMES.groups])[WORDS.items][made.id], made.group);
    assert.deepEqual(JSON.parse(files[made.sheetFile]), made.sheet);
    assert.deepEqual(JSON.parse(files[FILE_NAMES.unlocks])[WORDS.initial], made.starter);
});

test(fixture.titles.clash, async () =>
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

test(fixture.titles.remove, async () =>
{
    const { files, store, byKey } = await open();
    const entry = byKey(fixture.ids[0]);
    entry.Remove();
    await store.SaveAll();
    assert.equal(files[FILE_NAMES.pieces].includes(WORDS.removedCsvText), false);
    assert.deepEqual(JSON.parse(files[FILE_NAMES.gear]), []);
    assert.deepEqual(JSON.parse(files[FILE_NAMES.typed])[WORDS.armour], {});
    assert.deepEqual(JSON.parse(files[FILE_NAMES.groups])[WORDS.items], {});
});
