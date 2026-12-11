// The Stat formulas section edits each attribute's weight on a stat or combat-scaling row.
// Cases are in tests/fixtures/content-editor-attribute-weights.json; the real file is copied.
import assert from 'node:assert/strict';
import {
    copyFileSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { SourceItems } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { FieldProblems } from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';
import { ReadTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE = ReadTestFixture('content-editor-attribute-weights.json');
const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const SECTIONS = ResolveSections(EDITOR_CONFIG);
const SECTION = SECTIONS.find((section) => section.id === FIXTURE.sectionId);
const FIELD = SECTION.fields.find((field) => field.type === FIXTURE.fieldType);
const tempRoots = [];

after(() =>
{
    tempRoots.forEach((root) => rmSync(root, {
        recursive: true,
        force: true,
    }));
});

function tempCopy()
{
    const root = mkdtempSync(join(tmpdir(), FIXTURE.io.tempPrefix));
    tempRoots.push(root);
    [FIXTURE.file, FIXTURE.attributesFile].forEach((file) =>
    {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        copyFileSync(join(REPO_ROOT, file), join(root, file));
    });
    return root;
}

const readAt = (root, file) => readFileSync(join(root, file), FIXTURE.io.encoding);

function tempApi(root)
{
    return {
        ReadFile: async (file) => readAt(root, file),
        SaveFile: async () => ({}),
    };
}

async function openSection(root)
{
    const store = new ContentStore(
        tempApi(root),
        UI_CONFIG.sizes.jsonIndent,
        () =>
        {},
    );
    await store.Load(FIXTURE.file);
    await store.Load(FIXTURE.attributesFile);
    const entries = await LoadEntries(
        SECTION,
        EDITOR_CONFIG.fieldSets,
        store,
    );
    return {
        store,
        entries,
    };
}

function entryNamed(entries, key)
{
    const found = entries.find((entry) => entry.key === key);
    assert.ok(found, key);
    return found;
}

// A render context like ContentSection.FieldContext builds, applying edits to the entry.
function fieldContext(store, entry)
{
    const section = {
        selected: entry,
        store,
        AfterChange: () =>
        {},
    };
    return {
        path: FIELD.path,
        onChange: (value) => ContentSection.prototype.ApplyField.call(section, FIELD, value),
        refresh: () =>
        {},
        entryValue: () => entry.Read(),
        items: (source) => SourceItems(source, {
            store,
            sections: SECTIONS,
            entryValue: entry.Read(),
        }),
        kit: UI_CONFIG.formKit,
        problems: new FieldProblems().Scope(entry.key),
        slots: {
            Add: () =>
            {},
        },
    };
}

function drawLines(store, entry)
{
    const renderers = CreateFieldRenderers(UI_CONFIG);
    return renderers[FIELD.type].Control(FIELD, entry.Read(), fieldContext(store, entry));
}

function inputOf(lines, attributeLabel)
{
    const labels = lines.querySelectorAll(FIXTURE.selectors.label).map((label) => label.textContent);
    const index = labels.indexOf(attributeLabel);
    assert.ok(index >= 0, attributeLabel);
    return lines.querySelectorAll(FIXTURE.selectors.input)[index];
}

function withDom(run)
{
    const restore = installDom();
    try
    {
        return run();
    }
    finally
    {
        restore();
    }
}

function typeInto(input, text)
{
    input.value = text;
    input.dispatchEvent(new Event(FIXTURE.inputEvent));
}

test(FIXTURE.titles.section, () =>
{
    assert.ok(FIELD);
    assert.equal(FIELD.path, undefined);
    assert.equal(FIELD.from.file, FIXTURE.attributesFile);
});

test(FIXTURE.titles.entries, async () =>
{
    const { entries } = await openSection(tempCopy());
    const keys = entries.map((entry) => entry.key);
    FIXTURE.scalingEntries.forEach((key) => assert.ok(keys.includes(key), key));
});

test(FIXTURE.titles.lines, async () =>
{
    const root = tempCopy();
    const { store, entries } = await openSection(root);
    const attributes = JSON.parse(readAt(root, FIXTURE.attributesFile));
    withDom(() =>
    {
        const lines = drawLines(store, entryNamed(entries, FIXTURE.clears[0].entry));
        const labels = lines.querySelectorAll(FIXTURE.selectors.label).map((label) => label.textContent);
        assert.deepEqual(labels, attributes.map((attribute) => attribute.label));
    });
});

test(FIXTURE.titles.write, async () =>
{
    for (const edit of FIXTURE.edits)
    {
        const root = tempCopy();
        const { store, entries } = await openSection(root);
        const entry = entryNamed(entries, edit.entry);
        const attributes = JSON.parse(readAt(root, FIXTURE.attributesFile));
        const label = attributes.find((attribute) => attribute.id === edit.attribute).label;
        const before = structuredClone(entry.Read());
        withDom(() => typeInto(inputOf(drawLines(store, entry), label), edit.text));
        assert.deepEqual(entry.Read(), {
            ...before,
            [edit.attribute]: edit.expected,
        });
    }
});

test(FIXTURE.titles.clear, async () =>
{
    const [clear] = FIXTURE.clears;
    const root = tempCopy();
    const { store, entries } = await openSection(root);
    const entry = entryNamed(entries, clear.entry);
    const attributes = JSON.parse(readAt(root, FIXTURE.attributesFile));
    const label = attributes.find((attribute) => attribute.id === clear.attribute).label;
    const before = structuredClone(entry.Read());
    assert.equal(Object.hasOwn(before, clear.attribute), true);
    withDom(() => typeInto(inputOf(drawLines(store, entry), label), ''));
    const { [clear.attribute]: removed, ...rest } = before;
    assert.deepEqual(entry.Read(), rest);
});
