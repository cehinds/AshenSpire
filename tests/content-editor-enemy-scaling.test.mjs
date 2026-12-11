// The Enemy scaling Game rules section edits balanceLevels.enemyScaling. Cases: the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import FIXTURE from './fixtures/content-editor-enemy-scaling.json' with { type: 'json' };
import { ReadContentFile } from '../tools/content-editor-files.mjs';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const REPO_ROOT = fileURLToPath(new URL(FIXTURE.repoRoot, import.meta.url));
const SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.id === FIXTURE.sectionId);

async function openSection()
{
    const api = {
        ReadFile: (file) => ReadContentFile(REPO_ROOT, file),
        SaveFile: async () => ({}),
    };
    const store = new ContentStore(
        api,
        UI_CONFIG.sizes.jsonIndent,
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

test(FIXTURE.titles.entries, async () =>
{
    const { entries } = await openSection();
    assert.deepEqual(entries.map((entry) => entry.key), FIXTURE.entryKeys);
});

test(FIXTURE.titles.edit, async () =>
{
    const { store, entries } = await openSection();
    const edit = FIXTURE.edit;
    const entry = entries.find((candidate) => candidate.key === edit.entry);
    const before = structuredClone(entry.Read());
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
    assert.deepEqual(entry.Read(), {
        ...before,
        [edit.path]: edit.value,
    });
});
