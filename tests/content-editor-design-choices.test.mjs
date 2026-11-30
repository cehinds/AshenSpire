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

const FIXTURE_FILE = JSON.parse(readFileSync(
    new URL('./fixtures/design-choices.json', import.meta.url),
    'utf8',
));
const IO = FIXTURE_FILE.io;
const FIXTURE = FIXTURE_FILE.studio;
const MESSAGES = FIXTURE.messages;
const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const INDENT = UI_CONFIG.sizes.jsonIndent;
const SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.id === FIXTURE.sectionId);
const tempRoots = [];
const REMOVE_TREE = {
    recursive: true,
    force: true,
};
const MAKE_PARENTS = {
    recursive: true,
};

after(() =>
{
    for (const root of tempRoots)
    {
        rmSync(root, REMOVE_TREE);
    }
});

function tempCopy()
{
    const root = mkdtempSync(join(tmpdir(), IO.tempPrefix));
    tempRoots.push(root);
    const target = join(root, FIXTURE.file);
    mkdirSync(dirname(target), MAKE_PARENTS);
    copyFileSync(join(REPO_ROOT, FIXTURE.file), target);
    return root;
}

function readAt(root)
{
    return readFileSync(join(root, FIXTURE.file), IO.encoding);
}

// A ContentApi stand-in that reads the temp copy and saves through the real content handler.
function tempApi(root)
{
    return {
        ReadFile: async () => readAt(root),
        SaveFile: async (
            path,
            text,
            baseText,
        ) =>
        {
            const response = FakeResponse();
            const body = {
                path,
                text,
                baseHash: TextHash(baseText),
            };
            await HandleContentRequest(
                StudioPut(body),
                response,
                {
                    root,
                    editorWrite: true,
                },
            );
            assert.equal(
                response.status,
                CONTENT_STATUS.ok,
                response.body?.error,
            );
            return response.body;
        },
    };
}

async function openSection(root)
{
    const store = new ContentStore(
        tempApi(root),
        INDENT,
        () =>
        {},
    );
    await store.Load(FIXTURE.file);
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

function applyEdit(
    store,
    entry,
    edit,
)
{
    const field = SECTION.fields.find((candidate) => candidate.path === edit.path);
    const section = {
        selected: entry,
        store,
        AfterChange: () =>
        {},
    };
    ContentSection.prototype.ApplyField.call(
        section,
        field,
        edit.value,
    );
}

function changedLines(before, after)
{
    const beforeLines = before.split(IO.lineBreak);
    const afterLines = after.split(IO.lineBreak);
    assert.equal(
        afterLines.length,
        beforeLines.length,
        MESSAGES.sameLineCount,
    );
    return afterLines.filter((line, index) => line !== beforeLines[index]);
}

test(FIXTURE.testNames.entries, async () =>
{
    const root = tempCopy();
    const { entries } = await openSection(root);
    assert.equal(entries.length, FIXTURE.entryCount);
    const onDisk = JSON.parse(readAt(root));
    assert.deepEqual(entries[0].Read(), onDisk);
    for (const edit of FIXTURE.edits)
    {
        const hasField = SECTION.fields.some((field) => field.path === edit.path);
        assert.ok(hasField, edit.path);
        assert.ok(Object.hasOwn(onDisk, edit.path), edit.path);
    }
});

test(FIXTURE.testNames.saves, async () =>
{
    for (const edit of FIXTURE.edits)
    {
        const root = tempCopy();
        const before = readAt(root);
        const { store, entries } = await openSection(root);
        applyEdit(
            store,
            entries[0],
            edit,
        );
        const result = await store.SaveAll();
        assert.deepEqual(result.saved, [FIXTURE.file]);
        const after = readAt(root);
        const changed = changedLines(before, after);
        assert.equal(
            changed.length,
            FIXTURE.changedLineCount,
            `${edit.path}: ${MESSAGES.oneLineChanged}`,
        );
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
            `${edit.path}: ${MESSAGES.othersUnchanged}`,
        );
    }
});
