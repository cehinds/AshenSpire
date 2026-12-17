// A project draft saved before the game gained a key or column reads over the game's file as it
// is now. Cases are in tests/fixtures/stale-draft-load.json; the real files are only read.
import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import FIXTURE from './fixtures/stale-draft-load.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import {
    MergedFileText,
    ReadDraftedText,
} from '../tools/score-studio/contentEditor/draftedText.js';
import {
    EnsuredEntryValue,
    SetFieldWithMirrors,
} from '../tools/score-studio/contentEditor/fieldPaths.js';
import { ParseCsvTable } from '../tools/score-studio/contentEditor/csvText.js';
import {
    ExpandGameTokens,
    OverlayConfig,
    OverlayFolders,
} from '../tools/project-overlay-config.mjs';
import { CopyShadowSource } from '../tools/lib/overlaySource.mjs';
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { ReadKeyedFileText } from '../tools/lib/gameSettings.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), FIXTURE.rootStep);
const SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.id === FIXTURE.sectionId);
const shipped = JSON.parse(ReadKeyedFileText(ROOT, FIXTURE.jsonPath));

function staleDraft()
{
    const draft = {};
    FIXTURE.draftOnlyKeys.forEach((key) =>
    {
        draft[key] = shipped[key];
    });
    return draft;
}

function drafts(text, base)
{
    return {
        Read: () => text,
        Base: () => base,
    };
}

async function loaded(draft, base)
{
    const text = await ReadDraftedText(
        drafts(JSON.stringify(draft), base),
        FIXTURE.jsonPath,
        async () => JSON.stringify(shipped),
    );
    return JSON.parse(text);
}

test(FIXTURE.names.gainedKey, async () =>
{
    assert.deepEqual(await loaded(staleDraft()), {
        ...staleDraft(),
        [FIXTURE.gainedKey]: shipped[FIXTURE.gainedKey],
        $note_flags: shipped.$note_flags,
    });
});

test(FIXTURE.names.draftWins, async () =>
{
    const draft = {
        ...staleDraft(),
        types: FIXTURE.draftValue.types,
    };
    assert.deepEqual((await loaded(draft)).types, FIXTURE.draftValue.types);
});

test(FIXTURE.names.deletedStays, async () =>
{
    const base = {
        ...staleDraft(),
        [FIXTURE.gainedKey]: shipped[FIXTURE.gainedKey],
    };
    const result = await loaded(staleDraft(), JSON.stringify(base));
    assert.equal(Object.hasOwn(result, FIXTURE.gainedKey), false);
});

async function entryFor(text)
{
    const store = new ContentStore(
        {
            ReadFile: async () => text,
            SaveFile: async (path, saved) =>
            {
                store.saved = saved;
                return {};
            },
        },
        UI_CONFIG.sizes.jsonIndent,
        () =>
        {},
    );
    await store.Load(SECTION.file);
    const entries = await LoadEntries(
        SECTION,
        EDITOR_CONFIG.fieldSets,
        store,
    );
    return {
        store,
        entry: entries[0],
    };
}

test(FIXTURE.names.ensuredEntry, async () =>
{
    const { entry } = await entryFor(JSON.stringify(staleDraft()));
    assert.equal(entry.Read(), undefined);
    const field = SECTION.fields.find((candidate) => candidate.path === FIXTURE.gainedField);
    SetFieldWithMirrors(
        EnsuredEntryValue(entry),
        field,
        false,
    );
    assert.equal(entry.Read()[FIXTURE.gainedField], false);
});

test(FIXTURE.names.editSaved, async () =>
{
    const text = await ReadDraftedText(
        drafts(JSON.stringify(staleDraft())),
        FIXTURE.jsonPath,
        async () => JSON.stringify(shipped),
    );
    const { store, entry } = await entryFor(text);
    const field = SECTION.fields.find((candidate) => candidate.path === FIXTURE.gainedField);
    SetFieldWithMirrors(
        EnsuredEntryValue(entry),
        field,
        false,
    );
    store.MarkChanged(SECTION.file);
    await store.SaveAll();
    const saved = JSON.parse(store.saved);
    assert.equal(saved[FIXTURE.gainedKey][FIXTURE.gainedField], false);
    assert.equal(
        saved[FIXTURE.gainedKey].hasCost,
        shipped[FIXTURE.gainedKey].hasCost,
    );
});

test(FIXTURE.names.overlayKeeps, async () =>
{
    const config = OverlayConfig();
    const keyedPath = ExpandGameTokens(FIXTURE.jsonPath, config.gameId);
    const tempRoot = mkdtempSync(join(tmpdir(), FIXTURE.tempPrefix));
    try
    {
        CopyShadowSource(ROOT, config.shadowPrefixes, tempRoot);
        await BuildProjectOverlay({
            root: tempRoot,
            projectId: FIXTURE.projectId,
            payload: { gameContent: { [keyedPath]: JSON.stringify(staleDraft()) } },
            runStep: async (root, step, folders) =>
            {
                mkdirSync(folders.out, { recursive: true });
                return null;
            },
        });
        const { source } = OverlayFolders(tempRoot, FIXTURE.projectId);
        const result = JSON.parse(ReadKeyedFileText(source, keyedPath));
        assert.deepEqual(result[FIXTURE.gainedKey], shipped[FIXTURE.gainedKey]);
    }
    finally
    {
        rmSync(tempRoot, {
            recursive: true,
            force: true,
        });
    }
});

async function loadedCsv()
{
    return ReadDraftedText(
        drafts(FIXTURE.csvDraftText),
        FIXTURE.csvPath,
        async () => FIXTURE.csvGameText,
    );
}

test(FIXTURE.names.csvLoad, async () =>
{
    const table = ParseCsvTable(await loadedCsv());
    assert.equal(table.columns.includes(FIXTURE.csvGainedColumn), true);
    assert.deepEqual(table.rows, FIXTURE.csvExpectedLoad);
});

test(FIXTURE.names.csvSave, async () =>
{
    const merged = await loadedCsv();
    let savedText = null;
    const store = new ContentStore(
        {
            ReadFile: async () => merged,
            SaveFile: async (path, text) =>
            {
                savedText = text;
                return {};
            },
        },
        UI_CONFIG.sizes.jsonIndent,
        () =>
        {},
    );
    const table = await store.Load(FIXTURE.csvPath);
    table.rows[table.rows.length - 1].splice(
        0,
        FIXTURE.csvEditedRow.length,
        ...FIXTURE.csvEditedRow,
    );
    store.MarkChanged(FIXTURE.csvPath);
    await store.SaveAll();
    assert.equal(savedText, FIXTURE.csvExpectedSaved);
});

test(FIXTURE.names.csvOverlay, async () =>
{
    const text = MergedFileText(
        FIXTURE.csvPath,
        FIXTURE.csvDraftText,
        undefined,
        FIXTURE.csvGameText,
    );
    assert.deepEqual(ParseCsvTable(text).rows, FIXTURE.csvExpectedLoad);
});
