// The Game content Design choices section loads its file, edits one value and saves only it.
// Section, file and edits come from tests/fixtures/design-choices.json; saves go to a temp copy.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { HandleContentRequest } from '../tools/content-editor-save.mjs';
import { CONTENT_STATUS } from '../tools/content-editor-error.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { FakeResponse, StudioPut } from './helpers/content-editor-requests.mjs';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/design-choices.json', import.meta.url),
    'utf8',
)).studio;
const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const TEXT_ENCODING = 'utf8';
const LINE_BREAK = '\n';
const INDENT = UI_CONFIG.sizes.jsonIndent;
const SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.id === FIXTURE.sectionId);
const tempRoots = [];

after(() =>
{
    for (const root of tempRoots)
    {
        rmSync(root, { recursive: true, force: true });
    }
});

function tempCopy()
{
    const root = mkdtempSync(join(tmpdir(), 'design-choices-'));
    tempRoots.push(root);
    const target = join(root, FIXTURE.file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(REPO_ROOT, FIXTURE.file), target);
    return root;
}

function readAt(root)
{
    return readFileSync(join(root, FIXTURE.file), TEXT_ENCODING);
}

// A ContentApi stand-in that reads the temp copy and saves through the real content handler.
function tempApi(root)
{
    return {
        ReadFile: async () => readAt(root),
        SaveFile: async (path, text, baseText) =>
        {
            const response = FakeResponse();
            const body = {
                path,
                text,
                baseHash: TextHash(baseText),
            };
            await HandleContentRequest(StudioPut(body), response, {
                root,
                editorWrite: true,
            });
            assert.equal(response.status, CONTENT_STATUS.ok, response.body?.error);
            return response.body;
        },
    };
}

async function openSection(root)
{
    const store = new ContentStore(tempApi(root), INDENT, () => {});
    await store.Load(FIXTURE.file);
    const entries = await LoadEntries(SECTION, EDITOR_CONFIG.fieldSets, store);
    return {
        store,
        entries,
    };
}

function applyEdit(store, entry, edit)
{
    const field = SECTION.fields.find((candidate) => candidate.path === edit.path);
    const section = {
        selected: entry,
        store,
        AfterChange: () => {},
    };
    ContentSection.prototype.ApplyField.call(section, field, edit.value);
}

function changedLines(before, after)
{
    const beforeLines = before.split(LINE_BREAK);
    const afterLines = after.split(LINE_BREAK);
    assert.equal(afterLines.length, beforeLines.length, 'no line added or removed');
    return afterLines.filter((line, index) => line !== beforeLines[index]);
}

test('the Design choices section lists one entry holding every choice in its file', async () =>
{
    const root = tempCopy();
    const { entries } = await openSection(root);
    assert.equal(entries.length, 1);
    const onDisk = JSON.parse(readAt(root));
    assert.deepEqual(entries[0].Read(), onDisk);
    for (const edit of FIXTURE.edits)
    {
        assert.ok(SECTION.fields.some((field) => field.path === edit.path), edit.path);
        assert.ok(Object.hasOwn(onDisk, edit.path), edit.path);
    }
});

test('each edit saves only its own value', async () =>
{
    for (const edit of FIXTURE.edits)
    {
        const root = tempCopy();
        const before = readAt(root);
        const { store, entries } = await openSection(root);
        applyEdit(store, entries[0], edit);
        const result = await store.SaveAll();
        assert.deepEqual(result.saved, [FIXTURE.file]);
        const after = readAt(root);
        const changed = changedLines(before, after);
        assert.equal(changed.length, 1, `${edit.path}: one line changed`);
        const saved = JSON.parse(after);
        assert.deepEqual(saved[edit.path], edit.value);
        assert.deepEqual(
            {
                ...saved,
                [edit.path]: undefined,
            },
            {
                ...JSON.parse(before),
                [edit.path]: undefined,
            },
            `${edit.path}: every other value is unchanged`,
        );
    }
});
