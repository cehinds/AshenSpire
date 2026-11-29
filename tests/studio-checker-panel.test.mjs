// Studio's Test checkers section edits tests/registry.json suites, held by the runner's rules.
// Cases live in tests/fixtures/studio-checker-panel-cases.json; Save writes only the edit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LookUpPath } from '../src/model/valuePath.js';
import { SuiteLanes } from './checkers/suiteRules.mjs';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { SetFieldValue } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { RunFieldChecks } from '../tools/score-studio/contentEditor/formKit/fieldChecks.js';
import { FieldProblems } from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import '../tools/score-studio/contentEditor/formKit/suiteRulesCheck.js';
import { FormatJsonLike } from '../tools/score-studio/contentEditor/jsonText.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const TEXT_ENCODING = 'utf8';
const CASES_FILE = 'tests/fixtures/studio-checker-panel-cases.json';
const CASES = JSON.parse(readFileSync(join(REPO_ROOT, CASES_FILE), TEXT_ENCODING));
const SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.id === CASES.section);
const INDENT = UI_CONFIG.sizes.jsonIndent;
const LANE_FIELD = 'lane';
const PATH_SEPARATOR = '.';
const NEWLINE = '\n';
const WINDOWS_NEWLINE = /\r\n/g;
const NOTE_PREFIX = '$';
const REGISTRY_TEXT = readFileSync(join(REPO_ROOT, CASES.registry), TEXT_ENCODING)
    .replace(WINDOWS_NEWLINE, NEWLINE);

function memoryStore()
{
    const store = {
        root: JSON.parse(REGISTRY_TEXT),
        Load: async () => store.root,
        Root: () => store.root,
        SetRoot: (value) =>
        {
            store.root = value;
        },
        MarkChanged: () => {},
    };
    return store;
}

async function suiteEntry(store, suiteId)
{
    const entries = await LoadEntries(SECTION, EDITOR_CONFIG.fieldSets, store);
    const entry = entries.find((candidate) => candidate.key === suiteId);
    assert.ok(entry, `${suiteId} is listed`);
    return entry;
}

// The form can make an edit when a field has its path, or a map field holds it.
function formReaches(entry, path)
{
    return entry.fields.some((field) => field.path === path
        || path.startsWith(`${field.path}${PATH_SEPARATOR}`));
}

function problemPaths(entry)
{
    const problems = new FieldProblems();
    const scope = problems.Scope(entry.key);
    RunFieldChecks({
        names: SECTION.fieldChecks,
        entryValue: entry.Read(),
        scope,
        context: {
            kit: UI_CONFIG.formKit,
            entryKey: entry.key,
            sectionId: SECTION.id,
        },
    });
    return scope.All().map((problem) => problem.path);
}

function canonicalText(value)
{
    return `${JSON.stringify(value, null, INDENT)}${NEWLINE}`;
}

test('the Test checkers section lists every suite and none of the block notes', async () =>
{
    const store = memoryStore();
    const entries = await LoadEntries(SECTION, EDITOR_CONFIG.fieldSets, store);
    const suiteIds = Object.keys(store.root.suites).filter((key) => !key.startsWith(NOTE_PREFIX));
    assert.deepEqual(entries.map((entry) => entry.key), suiteIds);
});

test('every registry suite has its own criteria field set', () =>
{
    const { prefix } = SECTION.entries[0].fieldSetBy;
    for (const [id, suite] of Object.entries(JSON.parse(REGISTRY_TEXT).suites))
    {
        if (id.startsWith(NOTE_PREFIX))
        {
            continue;
        }
        const fieldSet = EDITOR_CONFIG.fieldSets[`${prefix}${suite.check}`];
        assert.ok(Array.isArray(fieldSet), `${id} has field set ${prefix}${suite.check}`);
    }
});

test('every suite in the registry opens with no problem', async () =>
{
    const entries = await LoadEntries(SECTION, EDITOR_CONFIG.fieldSets, memoryStore());
    for (const entry of entries)
    {
        assert.deepEqual(problemPaths(entry), [], entry.key);
    }
});

test('the lane field offers exactly the lanes the runner knows', () =>
{
    const laneField = SECTION.fields.find((field) => field.path === LANE_FIELD);
    assert.deepEqual(laneField.from.options, Object.values(SuiteLanes));
});

test('the registry is in the canonical layout Save keeps', () =>
{
    assert.equal(REGISTRY_TEXT, canonicalText(JSON.parse(REGISTRY_TEXT)));
});

for (const testCase of CASES.cases)
{
    test(testCase.name, async () =>
    {
        const store = memoryStore();
        const entry = await suiteEntry(store, testCase.suite);
        for (const edit of testCase.edits)
        {
            assert.ok(formReaches(entry, edit.path), `a form field reaches ${edit.path}`);
            SetFieldValue(entry.Read(), edit.path, structuredClone(edit.value));
        }
        assert.deepEqual(problemPaths(entry), testCase.problems);
        const saved = FormatJsonLike(REGISTRY_TEXT, store.root, INDENT);
        const expected = JSON.parse(REGISTRY_TEXT);
        for (const edit of testCase.edits)
        {
            SetFieldValue(expected.suites[testCase.suite], edit.path, structuredClone(edit.value));
        }
        assert.equal(saved, canonicalText(expected), 'only the edit changes the file');
        for (const [path, value] of Object.entries(testCase.writes))
        {
            const written = LookUpPath(JSON.parse(saved).suites[testCase.suite], path).value;
            assert.deepEqual(written, value, `${testCase.suite} writes ${path}`);
        }
    });
}
