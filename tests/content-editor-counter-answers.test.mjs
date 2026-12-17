// The Counter stacks section: attack tags read from the CSV tag tree, and the Counters answer
// control that saves only `counter.answerAttackTags`, every other byte unchanged.
import assert from 'node:assert/strict';
import {
    copyFileSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { ParseCsvTable } from '../tools/score-studio/contentEditor/csvText.js';
import {
    GetFieldValue,
    SetFieldWithMirrors,
} from '../tools/score-studio/contentEditor/fieldPaths.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import {
    SourceItems,
    SourceOptions,
} from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { SuggestionLists } from '../tools/score-studio/contentEditor/suggestionLists.js';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-counter-answers.json', import.meta.url),
    TEXT_ENCODING,
));
const LABEL_COLUMN = 'label';
const CHANGE_EVENT = 'change';
const TEMP_PREFIX = 'ashen-counter-answers-';
const LIST_PREFIX = 'test';
const SECTION = ResolveSections(EDITOR_CONFIG)
    .find((section) => section.id === FIXTURE.section.sectionId);
const KEYS = UI_CONFIG.formKit.allExceptOnly.keys;
const ANSWERS_FIELD = SECTION.fields.find((field) => field.path === FIXTURE.section.fieldPath);

function csvStore()
{
    return {
        Root: (file) =>
        {
            return file === FIXTURE.csvSource.file
                ? ParseCsvTable(FIXTURE.csvText)
                : undefined;
        },
    };
}

async function withDom(run)
{
    const restore = installDom();
    try
    {
        return await run(CreateFieldRenderers(UI_CONFIG));
    }
    finally
    {
        restore();
    }
}

// The checkbox and words of each drawn line, All first.
function drawnLines(control)
{
    return control.children.map((line) =>
    {
        const [label, box] = line.children;
        return {
            label,
            box,
        };
    });
}

// Draws the control; a click writes through `onWrite`, and the refresh redraws from `read()`.
function drawControl({ renderers, field, items, groupRows = [], read, onWrite })
{
    const state = {
        items,
        written: [],
        control: null,
    };
    const context = {
        path: field.path,
        kit: UI_CONFIG.formKit,
        items: (source) =>
        {
            return source === field.groupSource
                ? groupRows
                : items;
        },
        onChange: (next) =>
        {
            state.written.push(next);
            onWrite(next);
        },
        refresh: () =>
        {
            state.control = renderers[field.type].Control(field, read(), context);
        },
    };
    context.refresh();
    return state;
}

// Line 0 is All; an option or group heading is found by its hover, which starts with its id.
function clickLine(state, click)
{
    const lines = drawnLines(state.control);
    const hintStart = `${click}${FIXTURE.control.hintJoiner}`;
    const { box } = click === FIXTURE.control.allLine
        ? lines[0]
        : lines.find((line) => String(line.box.title).startsWith(hintStart));
    box.checked = !box.checked;
    box.dispatchEvent(new Event(CHANGE_EVENT));
}

function ticks(state)
{
    return drawnLines(state.control).map((line) => line.box.checked);
}

// A ContentStore whose section file is a temp copy; every other file is read from the repo.
function tempStore(folder)
{
    const tempFile = join(folder, FIXTURE.section.file.split('/').pop());
    copyFileSync(new URL(`../${FIXTURE.section.file}`, import.meta.url), tempFile);
    const api = {
        ReadFile: async (path) =>
        {
            return path === FIXTURE.section.file
                ? readFileSync(tempFile, TEXT_ENCODING)
                : readFileSync(new URL(`../${path}`, import.meta.url), TEXT_ENCODING);
        },
        SaveFile: async (path, text) =>
        {
            writeFileSync(tempFile, text);
        },
    };
    return {
        store: new ContentStore(api, UI_CONFIG.sizes.jsonIndent, () => {}),
        readSaved: () => readFileSync(tempFile, TEXT_ENCODING),
    };
}

function withoutAnswers(text)
{
    const value = JSON.parse(text);
    delete GetFieldValue(value, FIXTURE.section.entryPath)[FIXTURE.section.fieldPath];
    return value;
}

function sharedEnds(before, after)
{
    let start = 0;
    while (start < before.length && before[start] === after[start])
    {
        start += 1;
    }
    let end = 0;
    const room = Math.min(before.length, after.length) - start;
    while (end < room && before.at(-1 - end) === after.at(-1 - end))
    {
        end += 1;
    }
    return {
        start,
        end,
    };
}

// Only the answers key changed: the rest parses the same, and the bytes differ only inside the
// key's old value, or (for a new key) only by the inserted text and a separator comma.
function assertOnlyAnswersChanged(before, after)
{
    assert.deepEqual(withoutAnswers(after), withoutAnswers(before));
    const { start, end } = sharedEnds(before, after);
    const replaced = before.slice(start, before.length - end);
    const keyAt = before.indexOf(`"${FIXTURE.section.fieldPath}"`);
    if (keyAt < 0)
    {
        assert.match(replaced, /^[\s,]*$/);
        return;
    }
    assert.ok(start > keyAt, 'the change starts inside the answers key');
}

async function loadSection(store)
{
    const suggestions = new SuggestionLists({
        host: null,
        store,
        prefix: LIST_PREFIX,
        sectionId: SECTION.id,
        sections: ResolveSections(EDITOR_CONFIG),
    });
    const root = await store.Load(SECTION.file);
    await suggestions.LoadFor(SECTION.fields);
    const entry = GetFieldValue(root, FIXTURE.section.entryPath);
    return {
        entry,
        items: suggestions.Items(ANSWERS_FIELD.from, entry),
        groupRows: suggestions.Items(ANSWERS_FIELD.groupSource, entry),
    };
}

// Draws the real field on the loaded entry; each click writes as ContentSection.ApplyField does.
function drawSectionField(renderers, store, loaded)
{
    return drawControl({
        renderers,
        field: ANSWERS_FIELD,
        items: loaded.items,
        groupRows: loaded.groupRows,
        read: () => loaded.entry[ANSWERS_FIELD.path],
        onWrite: (next) =>
        {
            SetFieldWithMirrors(loaded.entry, ANSWERS_FIELD, next);
            store.MarkChanged(SECTION.file);
        },
    });
}

function savedAnswers(text)
{
    return GetFieldValue(JSON.parse(text), FIXTURE.section.entryPath)[ANSWERS_FIELD.path];
}

async function saveAndCompare(store, readSaved, before)
{
    const result = await store.SaveAll();
    assert.deepEqual(result.saved, [SECTION.file]);
    const after = readSaved();
    assertOnlyAnswersChanged(before, after);
    return after;
}

test('the answers control ticks All minus except, or only, and writes each click', async () =>
{
    await withDom((renderers) =>
    {
        const { field, items } = FIXTURE.control;
        let value;
        const state = drawControl({
            renderers,
            field,
            items,
            read: () => value,
            onWrite: (next) =>
            {
                value = next;
            },
        });
        const lines = drawnLines(state.control);
        assert.deepEqual(lines.map((line) => line.label.textContent), FIXTURE.control.labels);
        assert.equal(lines[1].box.title, FIXTURE.control.firstOptionHint);
        assert.ok(ticks(state).every(Boolean));
        for (const step of FIXTURE.control.steps)
        {
            clickLine(state, step.click);
            assert.deepEqual(state.written.at(-1), step.writes, step.click);
            assert.deepEqual(ticks(state), step.shows, step.click);
        }
    });
});

test('a grouped answers control heads each family and ticks a whole family at once', async () =>
{
    await withDom((renderers) =>
    {
        const { field, items, groupRows, labels, steps } = FIXTURE.grouped;
        let value;
        const state = drawControl({
            renderers,
            field,
            items,
            groupRows,
            read: () => value,
            onWrite: (next) =>
            {
                value = next;
            },
        });
        assert.deepEqual(drawnLines(state.control).map((line) => line.label.textContent), labels);
        for (const step of steps)
        {
            clickLine(state, step.click);
            assert.deepEqual(state.written.at(-1), step.writes, step.click);
            assert.deepEqual(ticks(state), step.shows, step.click);
        }
    });
});

test('a CSV source lists the rows its whereIn keeps, by id', () =>
{
    const context = {
        store: csvStore(),
        sections: [],
    };
    assert.deepEqual(SourceOptions(FIXTURE.csvSource, context), FIXTURE.csvOptions);
    const labels = Object.fromEntries(SourceItems(FIXTURE.csvSource, context).map((entry) =>
    {
        return [
            entry.value,
            entry.item[LABEL_COLUMN],
        ];
    }));
    assert.deepEqual(labels, FIXTURE.csvLabels);
});

test('Counter stacks lists attack tags from nodes.csv and saves only answerAttackTags', async () =>
{
    const folder = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    try
    {
        const { store, readSaved } = tempStore(folder);
        const loaded = await loadSection(store);
        const listed = loaded.items.map((entry) => entry.value);
        FIXTURE.section.listsTags.forEach((tag) => assert.ok(listed.includes(tag), tag));
        FIXTURE.section.hidesTags.forEach((tag) => assert.ok(!listed.includes(tag), tag));
        const original = readSaved();
        await withDom(async (renderers) =>
        {
            const state = drawSectionField(renderers, store, loaded);
            const drawnLabels = drawnLines(state.control).map((line) => line.label.textContent);
            FIXTURE.section.headings.forEach((heading) =>
            {
                assert.ok(drawnLabels.includes(heading), heading);
            });
            const unticked = listed[FIXTURE.section.allOffAfterUntick];
            clickLine(state, unticked);
            clickLine(state, FIXTURE.control.allLine);
            const allOff = await saveAndCompare(store, readSaved, original);
            assert.deepEqual(savedAnswers(allOff), {
                [KEYS.all]: false,
                [KEYS.except]: [],
                [KEYS.only]: listed.filter((tag) => tag !== unticked),
            });
            clickLine(state, FIXTURE.control.allLine);
            const ignored = listed[FIXTURE.section.allOnThenUntick];
            clickLine(state, ignored);
            const allOn = await saveAndCompare(store, readSaved, allOff);
            assert.deepEqual(savedAnswers(allOn), {
                [KEYS.all]: true,
                [KEYS.except]: [ignored],
                [KEYS.only]: [],
            });
        });
    }
    finally
    {
        rmSync(folder, {
            recursive: true,
            force: true,
        });
    }
});
