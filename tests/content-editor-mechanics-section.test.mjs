// The Mechanics section: one section per file of the mechanics folder, a variant added with New
// extends a base and holds only its tweaks, and the settings drawn follow the stored values.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import cases from './fixtures/content-editor-mechanics-section.json' with { type: 'json' };
import { ListContentFolder } from '../tools/content-editor-files.mjs';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import {
    RegisterCreateHook,
    RunCreateHooks,
} from '../tools/score-studio/contentEditor/createHooks.js';
import { LoadSelfTemplates } from '../tools/score-studio/contentEditor/entryTemplates.js';
import { InferredFields } from '../tools/score-studio/contentEditor/inferFields.js';
import { ListTemplateValues } from '../tools/score-studio/contentEditor/listValues.js';
import { CreateFromTemplate } from '../tools/score-studio/contentEditor/newEntry.js';
import {
    API_CONFIG,
    EDITOR_CONFIG,
    ExpandedSections,
    UI_CONFIG,
} from './helpers/content-editor-config.mjs';

const INDENT = UI_CONFIG.sizes.jsonIndent;
const TEXT_ENCODING = cases.encoding;
const sections = await ExpandedSections();
const section = sections.find((candidate) => candidate.id === cases.section);
const templateSource = {
    ...EDITOR_CONFIG.templates,
    extension: API_CONFIG.listExtension,
};

// The repo's files, listed and read as the server does, with every save kept instead of written.
function fakeApi()
{
    const api = {
        saved: new Map(),
        ReadFile: async (path) => readFileSync(join(REPO_ROOT, path), TEXT_ENCODING),
        ListFolder: (folder) => ListContentFolder(REPO_ROOT, folder),
        SaveFile: async (path, text) =>
        {
            api.saved.set(path, text);
            return { ok: true };
        },
    };
    return api;
}

async function openStore()
{
    const api = fakeApi();
    const store = new ContentStore(api, INDENT, () => {});
    await store.Load(section.file);
    const templates = await LoadSelfTemplates(section, templateSource, store);
    return {
        api,
        store,
        templates,
    };
}

function entryOf(store, key)
{
    return {
        key,
        Read: () => store.Root(section.file)[key],
        View: () => store.Root(section.file)[key],
    };
}

test(cases.names.listing, () =>
{
    const listed = sections
        .filter((candidate) => candidate.id.startsWith(cases.sectionPrefix))
        .map((candidate) => candidate.id);
    assert.deepEqual(listed, cases.listedSections);
    assert.ok(!sections.some((candidate) => candidate.id === cases.excludedSection));
});

test(cases.names.templates, async () =>
{
    const { templates } = await openStore();
    const ids = templates.TemplateIds();
    for (const id of cases.templateIds)
    {
        assert.ok(ids.includes(id), id);
    }
});

test(cases.names.adding, async () =>
{
    const { api, store, templates } = await openStore();
    const before = structuredClone(store.Root(section.file));
    const result = CreateFromTemplate({
        section,
        store,
        templates,
        entries: [],
        templateId: cases.newEntry.extends,
        id: cases.newEntry.id,
        extension: API_CONFIG.listExtension,
    });
    assert.equal(result.key, cases.newEntry.id);
    assert.deepEqual(
        store.Root(section.file)[cases.newEntry.id],
        { extends: cases.newEntry.extends },
    );
    const saved = await store.SaveAll();
    assert.deepEqual(saved.saved, [section.file]);
    const written = JSON.parse(api.saved.get(section.file));
    assert.deepEqual(written, {
        ...before,
        [cases.newEntry.id]: { extends: cases.newEntry.extends },
    });
    assert.deepEqual(Object.keys(written).slice(0, Object.keys(before).length), Object.keys(before));
});

test(cases.names.badIds, async () =>
{
    const { store, templates } = await openStore();
    for (const row of cases.badIds)
    {
        const result = CreateFromTemplate({
            section,
            store,
            templates,
            entries: [],
            templateId: cases.newEntry.extends,
            id: row.id,
            extension: API_CONFIG.listExtension,
        });
        assert.ok(result.problem, row.why);
    }
    assert.equal(store.DirtyPaths().length, 0);
});

test(cases.names.inherits, async () =>
{
    const { store, templates } = await openStore();
    const inherited = templates.Inherited(store.Root(section.file)[cases.inherited.entry]);
    assert.equal(inherited[cases.inherited.key], cases.inherited.value);
    store.Root(section.file)[cases.baseEdit.base][cases.baseEdit.key] = cases.baseEdit.value;
    const seen = templates.ResolvedValue(
        store.Root(section.file)[cases.baseEdit.seenBy],
        cases.baseEdit.seenBy,
    );
    assert.equal(seen[cases.baseEdit.key], cases.baseEdit.value);
});

test(cases.names.fields, async () =>
{
    const { store, templates } = await openStore();
    const wanted = cases.fields.entry;
    const resolved = templates.ResolvedValue(store.Root(section.file)[wanted], wanted);
    const fields = InferredFields(resolved, {});
    for (const expected of cases.fields.expect)
    {
        const field = fields.find((candidate) => candidate.path === expected.path);
        assert.deepEqual({ ...field }, { ...field, ...expected }, expected.path);
    }
    for (const path of cases.fields.absent)
    {
        assert.ok(!fields.some((field) => field.path === path), path);
    }
    for (const sample of cases.fields.samples)
    {
        const drawn = InferredFields(sample.value, {});
        assert.deepEqual(drawn.map((field) => field.path), sample.expect.map((row) => row.path));
        for (const expected of sample.expect)
        {
            const field = drawn.find((candidate) => candidate.path === expected.path);
            assert.deepEqual({ ...field }, { ...field, ...expected }, expected.path);
        }
    }
});

test(cases.names.parent, async () =>
{
    const { store } = await openStore();
    const wording = (key) => ListTemplateValues(section.listValues, entryOf(store, key));
    assert.equal(wording(cases.parentWord.base).parent, cases.noParent);
    assert.equal(wording(cases.parentWord.variant).parent, cases.parentWord.parent);
});

test(cases.names.hooks, async () =>
{
    const ran = [];
    RegisterCreateHook(cases.hooks.first, (context) => ran.push([cases.hooks.first, context.id]));
    RegisterCreateHook(cases.hooks.second, (context) => ran.push([cases.hooks.second, context.id]));
    await RunCreateHooks(
        [cases.hooks.first, cases.hooks.unknown, cases.hooks.second],
        cases.hooks.context,
    );
    assert.deepEqual(ran, [
        [cases.hooks.first, cases.hooks.context.id],
        [cases.hooks.second, cases.hooks.context.id],
    ]);
    await RunCreateHooks(undefined, cases.hooks.context);
    assert.equal(ran.length, cases.hooks.ranCount);
});

test(cases.names.onCreate, () =>
{
    assert.deepEqual(section.onCreate, [cases.onCreate]);
});
