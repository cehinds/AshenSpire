// The Tags, Schools and Flasks sections of Game rules: an unchanged save keeps every byte, edits
// and new entries round-trip, and a new tag or school joins every list that reads its file at once.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { LoadEntryTemplates } from '../tools/score-studio/contentEditor/entryTemplates.js';
import { CodecFor } from '../tools/score-studio/contentEditor/fileCodecs.js';
import { SourceOptions } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { CreateFromTemplate } from '../tools/score-studio/contentEditor/newEntry.js';
import { EDITOR_CONFIG, ExpandedSections, UI_CONFIG } from './helpers/content-editor-config.mjs';

const CASES = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-list-editors.json', import.meta.url),
    'utf8',
));
const TEXT_ENCODING = 'utf8';
const INDENT = UI_CONFIG.sizes.jsonIndent;
const NO_EXTENSION = '';
const LINE_BREAK = '\n';

const root = mkdtempSync(join(tmpdir(), 'content-editor-list-editors-'));
after(() => rmSync(root, { recursive: true, force: true }));

function copyFixtureFiles()
{
    for (const path of CASES.files)
    {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        cpSync(join(REPO_ROOT, path), join(root, path));
    }
}

function readCopy(path)
{
    return readFileSync(join(root, path), TEXT_ENCODING);
}

// A ContentApi over the temp copies: reads them and writes saves back to them.
function tempApi()
{
    return {
        ReadFile: async (path) => readCopy(path),
        SaveFile: async (path, text) =>
        {
            writeFileSync(join(root, path), text, TEXT_ENCODING);
            return { path };
        },
    };
}

async function openSection(sectionId)
{
    const sections = await ExpandedSections();
    const section = sections.find((candidate) => candidate.id === sectionId);
    const store = new ContentStore(tempApi(), INDENT, () => {});
    const entries = await LoadEntries(section, EDITOR_CONFIG.fieldSets, store);
    const templates = await LoadEntryTemplates(section, EDITOR_CONFIG.templates, store);
    return {
        section,
        sections,
        store,
        entries,
        templates,
    };
}

function findEntry(opened, key)
{
    return opened.entries.find((candidate) => candidate.key === key);
}

function create(opened, testCase)
{
    return CreateFromTemplate({
        section: opened.section,
        store: opened.store,
        templates: opened.templates,
        entries: opened.entries,
        templateId: testCase.template,
        id: testCase.typedId,
        extension: NO_EXTENSION,
    });
}

function optionsOf(opened, source)
{
    return SourceOptions(source, {
        store: opened.store,
        sections: opened.sections,
    });
}

function changedLineCount(before, after)
{
    const beforeLines = before.split(LINE_BREAK);
    const afterLines = after.split(LINE_BREAK);
    const length = Math.max(beforeLines.length, afterLines.length);
    let count = 0;
    for (let index = 0; index < length; index += 1)
    {
        count += beforeLines[index] === afterLines[index]
            ? 0
            : 1;
    }
    return count;
}

// Every id in the saved file, in file order: a CSV row's first cell, a list item's id.
function fileIds(file)
{
    const parsed = CodecFor(file).Parse(readCopy(file));
    return Array.isArray(parsed)
        ? parsed.map((item) => item.id)
        : parsed.rows.map((cells) => cells[0]);
}

async function saveEdit(opened, change)
{
    change();
    opened.store.MarkChanged(opened.section.file);
    await opened.store.SaveAll();
    return readCopy(opened.section.file);
}

test('each list section saves its file unchanged, byte for byte', async () =>
{
    for (const sectionId of CASES.unchanged)
    {
        copyFixtureFiles();
        const opened = await openSection(sectionId);
        const { file } = opened.section;
        const before = readCopy(file);
        const codec = CodecFor(file);
        const formatted = codec.Format(
            before,
            codec.Parse(before),
            INDENT,
        );
        assert.equal(formatted, before, `${sectionId}: formatting an unedited file`);
        assert.ok(opened.entries.length > 0, `${sectionId}: lists entries`);
        const saved = await saveEdit(opened, () => {});
        assert.equal(saved, before, `${sectionId}: saving with no edit`);
    }
});

test('an edited field saves only its line, reads back, and setting it back restores the file', async () =>
{
    for (const edit of CASES.edits)
    {
        copyFixtureFiles();
        const opened = await openSection(edit.section);
        const before = readCopy(opened.section.file);
        const record = findEntry(opened, edit.entry).Read();
        const original = record[edit.path];
        const saved = await saveEdit(opened, () =>
        {
            record[edit.path] = edit.value;
        });
        assert.equal(changedLineCount(before, saved), 1, `${edit.entry}: one line changes`);
        const reopened = await openSection(edit.section);
        assert.equal(findEntry(reopened, edit.entry).Read()[edit.path], edit.value);
        const restored = await saveEdit(opened, () =>
        {
            record[edit.path] = original;
        });
        assert.equal(restored, before, `${edit.entry}: set back`);
    }
});

test('a new entry lands after its group, joins every list at once, and removing it restores the file', async () =>
{
    for (const testCase of CASES.creates)
    {
        copyFixtureFiles();
        const opened = await openSection(testCase.section);
        const { file } = opened.section;
        const before = readCopy(file);
        const result = create(opened, testCase);
        assert.equal(result.problem, undefined, `${testCase.id}: no problem`);
        assert.equal(result.id, testCase.id);
        for (const source of testCase.listedBy)
        {
            assert.ok(optionsOf(opened, source).includes(testCase.id), `${testCase.id} unsaved`);
        }
        for (const source of testCase.notListedBy)
        {
            assert.ok(!optionsOf(opened, source).includes(testCase.id), `${testCase.id} kept out`);
        }
        const listed = await LoadEntries(opened.section, EDITOR_CONFIG.fieldSets, opened.store);
        const record = listed.find((candidate) => candidate.key === testCase.id).Read();
        await saveEdit(opened, () => Object.assign(record, testCase.set));
        const reopened = await openSection(testCase.section);
        const ids = fileIds(file);
        assert.equal(ids[ids.indexOf(testCase.after) + 1], testCase.id, `${testCase.id} placed`);
        const savedValue = findEntry(reopened, testCase.id).Read();
        for (const [key, value] of Object.entries(testCase.set))
        {
            assert.equal(savedValue[key], value, `${testCase.id}.${key} saved`);
        }
        findEntry(reopened, testCase.id).Remove();
        await reopened.store.SaveAll();
        assert.equal(readCopy(file), before, `${testCase.id}: removed`);
    }
});

test('a new id that is taken or badly formed is refused', async () =>
{
    copyFixtureFiles();
    for (const testCase of CASES.refusedIds)
    {
        const opened = await openSection(testCase.section);
        const result = create(opened, testCase);
        assert.ok(result.problem, `${testCase.typedId} refused`);
        assert.equal(opened.store.DirtyPaths().length, 0);
    }
});
