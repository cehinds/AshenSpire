// Score Studio lists the game's statuses and objects and saves a tag without touching other art.
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import fixture from './fixtures/studio-status-symbol.json' with { type: 'json' };
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { ReadContentFile, SaveContentFile } from '../tools/content-editor-files.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { SuggestionLists } from '../tools/score-studio/contentEditor/suggestionLists.js';
import { TagGroups } from '../tools/score-studio/contentEditor/formKit/tagArt.js';

const sections = ResolveSections(EDITOR_CONFIG);
const section = sections.find((row) => row.id === fixture.section);
const field = section.fields.find((row) => row.path === fixture.field);

async function tempStudio(context)
{
    const root = await mkdtemp(join(tmpdir(), 'studio-status-symbol-'));
    context.after(() => rm(root, { recursive: true, force: true }));
    const baseSource = field.tagGroups.find((group) => group.source.file).source.file;
    await mkdir(dirname(join(root, baseSource)), { recursive: true });
    await copyFile(new URL('../' + baseSource, import.meta.url), join(root, baseSource));
    const target = join(root, section.file);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(new URL('../' + section.file, import.meta.url), target);
    const api = {
        ReadFile: (path) => ReadContentFile(root, path),
        SaveFile: (path, text, before) => SaveContentFile(root, path, text, TextHash(before)),
    };
    const store = new ContentStore(
        api,
        UI_CONFIG.sizes.jsonIndent,
        () => {},
    );
    await store.Load(section.file);
    const [entry] = await LoadEntries(section, EDITOR_CONFIG.fieldSets, store);
    return { store, target, entry };
}

function setField(store, selected, field, value)
{
    ContentSection.prototype.ApplyField.call(
        { selected, store, AfterChange: () => {} },
        field,
        value,
    );
}

test('Studio offers registered status objects and saves only the edited symbol', async (context) =>
{
    const { store, target, entry } = await tempStudio(context);
    const original = structuredClone(entry.Read());
    const lists = new SuggestionLists({ store, sections });
    await lists.LoadFor([field]);
    const groups = TagGroups(field, { items: (source) => lists.Items(source, original) });
    const baseTags = groups.flatMap((group) => group.options);
    assert.ok(baseTags.some((row) => row.id === fixture.baseStatus));
    const tag = groups.flatMap((group) => group.options).find((row) => row.id === fixture.status);
    assert.equal(tag.name, fixture.label);
    assert.ok(lists.Options(field.from, original).includes(fixture.object));
    const changed = {
        ...original[field.path],
        [tag.id]: fixture.object,
    };
    setField(store, entry, field, changed);
    const save = await store.SaveAll();
    assert.deepEqual(save.saved, [section.file]);
    assert.deepEqual(save.refused, []);
    const expected = { ...original, [field.path]: changed };
    const expectedText = JSON.stringify(expected, null, UI_CONFIG.sizes.jsonIndent) + '\n';
    assert.equal(await readFile(target, 'utf8'), expectedText);
});


test('Studio saves a layered recipe and edits an individual cutout without changing its peers',
    async (context) =>
{
    const { store, target, entry } = await tempStudio(context);
    const original = structuredClone(entry.Read());
    const recipes = section.fields.find((row) => row.path === fixture.recipes);
    const configured = { ...original[recipes.path], [fixture.baseStatus]: fixture.recipe };
    setField(store, entry, recipes, structuredClone(configured));
    const entries = await LoadEntries(section, EDITOR_CONFIG.fieldSets, store);
    const selected = entries.find((row) => row.key === fixture.baseStatus);
    assert.deepEqual(selected.Read(), fixture.recipe);
    const control = selected.fields.find((row) => row.path === fixture.artField);
    const lists = new SuggestionLists({ store, sections });
    await lists.LoadFor(selected.fields);
    assert.ok(lists.Options(control.from, selected.Read()).includes(fixture.art));
    setField(store, selected, control, fixture.art);
    const save = await store.SaveAll();
    assert.deepEqual(save.refused, []);
    assert.deepEqual(save.saved, [section.file]);
    const expected = { ...original, [recipes.path]: configured };
    expected[recipes.path][fixture.baseStatus] = {
        ...fixture.recipe,
        back: { ...fixture.recipe.back, assetId: fixture.art },
    };
    const expectedText = JSON.stringify(expected, null, UI_CONFIG.sizes.jsonIndent) + '\n';
    assert.equal(await readFile(target, 'utf8'), expectedText);
});
