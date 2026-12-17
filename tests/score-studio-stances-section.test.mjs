// Score Studio's Stances section edits the Core bundle's stance settings; a save changes only the
// edited lines, and a missing setting shows the module default the game plays.
import assert from 'node:assert/strict';
import {
    copyFileSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { mergeGameSettings } from '../engine/kernel/gameConfig.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { ValueOrDefault } from '../tools/score-studio/contentEditor/defaultFrom.js';
import {
    GetFieldValue,
    SetFieldWithMirrors,
} from '../tools/score-studio/contentEditor/fieldPaths.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const FIXTURE = JSON.parse(
    readFileSync(join(REPO_ROOT, 'tests/fixtures/score-studio-stances-section.json'), 'utf8'),
);
const TEXT_ENCODING = 'utf8';
const LINE_BREAKS = /\r?\n/;
const INDENT = UI_CONFIG.sizes.jsonIndent;
const SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.id === FIXTURE.sectionId);
const scratch = mkdtempSync(join(tmpdir(), 'studio-stances-'));

after(() =>
{
    rmSync(scratch, { recursive: true, force: true });
});

function repoText(path)
{
    return readFileSync(join(REPO_ROOT, path), TEXT_ENCODING);
}

// The bundle is read from and saved to a temp copy; the real file is never written.
function scratchApi()
{
    const copyPath = join(scratch, FIXTURE.bundleFile);
    mkdirSync(dirname(copyPath), { recursive: true });
    copyFileSync(join(REPO_ROOT, FIXTURE.bundleSource), copyPath);
    const pathOf = (path) => path === FIXTURE.bundleFile
        ? copyPath
        : join(REPO_ROOT, path);
    return {
        copyPath,
        ReadFile: async (path) => readFileSync(pathOf(path), TEXT_ENCODING),
        SaveFile: async (path, text) =>
        {
            writeFileSync(pathOf(path), text);
            return { ok: true };
        },
    };
}

// The lines between the longest shared head and tail of two texts.
function changedLines(before, after)
{
    const first = before.split(LINE_BREAKS);
    const second = after.split(LINE_BREAKS);
    let head = 0;
    while (head < first.length && first[head] === second[head])
    {
        head++;
    }
    let tail = 0;
    while (
        tail < first.length - head
        && first[first.length - 1 - tail] === second[second.length - 1 - tail]
    )
    {
        tail++;
    }
    return {
        removed: first.slice(head, first.length - tail),
        added: second.slice(head, second.length - tail),
    };
}

async function loadedSection()
{
    const api = scratchApi();
    const store = new ContentStore(api, INDENT, () => {});
    await store.Load(SECTION.file);
    await store.Load(FIXTURE.defaultsFile);
    const [entry] = await LoadEntries(SECTION, EDITOR_CONFIG.fieldSets || {}, store);
    return {
        api,
        store,
        entry,
    };
}

test('the Stances section edits the Core bundle stance settings', () =>
{
    assert.equal(SECTION.file, FIXTURE.bundleFile);
    assert.equal(SECTION.entries[0].path, FIXTURE.modulePath);
    assert.ok(SECTION.fixedEntries);
});

async function savedChange(testCase)
{
    const { api, store, entry } = await loadedSection();
    for (const edit of testCase.edits)
    {
        const field = entry.fields.find((candidate) => candidate.path === edit.path);
        SetFieldWithMirrors(entry.Read(), field, edit.value);
    }
    store.MarkChanged(SECTION.file);
    const result = await store.SaveAll();
    assert.deepEqual(result.saved, [SECTION.file], testCase.name);
    const saved = readFileSync(api.copyPath, TEXT_ENCODING);
    return changedLines(repoText(FIXTURE.bundleSource), saved);
}

test('a save changes only the edited lines', async () =>
{
    for (const testCase of FIXTURE.cases)
    {
        const expected = {
            removed: testCase.removed,
            added: testCase.added,
        };
        assert.deepEqual(await savedChange(testCase), expected, testCase.name);
    }
});

test('a missing setting shows the value the game plays', async () =>
{
    const { store, entry } = await loadedSection();
    const defaults = JSON.parse(repoText(FIXTURE.defaultsFile));
    const played = mergeGameSettings(defaults, entry.Read());
    for (const field of entry.fields.filter((candidate) => candidate.defaultFrom))
    {
        const own = GetFieldValue(entry.Read(), field.path);
        const shown = ValueOrDefault(field, own, store);
        assert.deepEqual(shown, GetFieldValue(played, field.path), field.path);
    }
});
