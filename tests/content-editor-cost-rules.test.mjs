// The Game rules Costs section lists each cost and edits its enabled switch and per.
// Saves go to a temp copy; only the edited value may change in scoring.json.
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
import { TextHash } from '../tools/content-editor-hash.mjs';
import { HandleContentRequest } from '../tools/content-editor-save.mjs';
import { CONTENT_STATUS } from '../tools/content-editor-error.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { FakeResponse, StudioPut } from './helpers/content-editor-requests.mjs';
import { ReadTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE = ReadTestFixture('content-editor-cost-rules.json');
const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const INDENT = UI_CONFIG.sizes.jsonIndent;
const SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.id === FIXTURE.sectionId);
const tempRoots = [];
const REMOVE_TREE = {
    recursive: true,
    force: true,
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
    const root = mkdtempSync(join(tmpdir(), FIXTURE.io.tempPrefix));
    tempRoots.push(root);
    const target = join(root, FIXTURE.file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(REPO_ROOT, FIXTURE.file), target);
    return root;
}

const readAt = (root) => readFileSync(join(root, FIXTURE.file), FIXTURE.io.encoding);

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
    assert.ok(field, edit.path);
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

test('the Costs section lists every cost in scoring.json', async () =>
{
    const { entries } = await openSection(tempCopy());
    const onDisk = JSON.parse(readAt(tempCopy()))[FIXTURE.costsPath];
    assert.deepEqual(entries.length, FIXTURE.entryKeys.length);
    entries.forEach((entry, index) =>
    {
        assert.deepEqual(entry.Read(), onDisk[FIXTURE.entryKeys[index]]);
    });
});

test('each Costs edit saves only its own value', async () =>
{
    for (const edit of FIXTURE.edits)
    {
        const root = tempCopy();
        const before = JSON.parse(readAt(root));
        const { store, entries } = await openSection(root);
        const entry = entries[FIXTURE.entryKeys.indexOf(edit.entry)];
        applyEdit(
            store,
            entry,
            edit,
        );
        await store.SaveAll();
        const after = JSON.parse(readAt(root));
        assert.equal(after[FIXTURE.costsPath][edit.entry][edit.path], edit.value);
        delete after[FIXTURE.costsPath][edit.entry][edit.path];
        delete before[FIXTURE.costsPath][edit.entry][edit.path];
        assert.deepEqual(
            after,
            before,
            `${edit.entry}.${edit.path}: nothing else changed`,
        );
    }
});
