// The Hand rules Game rules section: its rows come from the Core pack's handRules file, the list
// editor flips only each row's flag, and a count edit changes only the count.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import FIXTURE from './fixtures/content-editor-hand-rules.json' with { type: 'json' };
import { ReadContentFile } from '../tools/content-editor-files.mjs';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import {
    OptionListState,
    SetOptionActive,
} from '../tools/score-studio/contentEditor/optionListModel.js';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const REPO_ROOT = fileURLToPath(new URL(FIXTURE.repoRoot, import.meta.url));
const SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.id === FIXTURE.sectionId);

async function openStore()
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

    return store;
}

function entriesOf(store)
{
    return LoadEntries(
        SECTION,
        EDITOR_CONFIG.fieldSets,
        store,
    );
}

test(FIXTURE.titles.entries, async () =>
{
    const entries = await entriesOf(await openStore());
    assert.deepEqual(entries.map((entry) => entry.key), FIXTURE.activeKeys);
});

test(FIXTURE.titles.list, async () =>
{
    const store = await openStore();
    const rows = () => store.Root(FIXTURE.file).rows;
    const before = structuredClone(rows());
    const state = OptionListState(store, FIXTURE.file, FIXTURE.kind);
    assert.deepEqual(state.active, FIXTURE.activeKeys);
    assert.ok(state.addable.includes(FIXTURE.addable));
    SetOptionActive(store, FIXTURE.file, FIXTURE.kind, FIXTURE.addable, true);
    SetOptionActive(store, FIXTURE.file, FIXTURE.kind, FIXTURE.removed, false);
    assert.equal(rows()[FIXTURE.addable][FIXTURE.flag], true);
    assert.equal(rows()[FIXTURE.removed][FIXTURE.flag], false);
    const { [FIXTURE.flag]: unusedFlag, ...kept } = before[FIXTURE.removed];
    const { [FIXTURE.flag]: unusedFlagNow, ...keptNow } = rows()[FIXTURE.removed];
    assert.deepEqual(keptNow, kept);
});

test(FIXTURE.titles.edit, async () =>
{
    const store = await openStore();
    const edit = FIXTURE.edit;
    SetOptionActive(store, FIXTURE.file, FIXTURE.kind, edit.entry, true);
    const before = structuredClone(store.Root(FIXTURE.file).rows);
    const entry = (await entriesOf(store)).find((candidate) => candidate.key === edit.entry);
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
    assert.deepEqual(store.Root(FIXTURE.file).rows, {
        ...before,
        [edit.entry]: {
            ...before[edit.entry],
            [edit.path]: edit.value,
        },
    });
});

test(FIXTURE.titles.words, async () =>
{
    const store = await openStore();
    const state = OptionListState(store, FIXTURE.file, FIXTURE.kind);
    const words = state.words[FIXTURE.words.id];
    assert.equal(words.label, FIXTURE.words.label);
    assert.ok(words.note.startsWith(FIXTURE.words.noteStart));
});
