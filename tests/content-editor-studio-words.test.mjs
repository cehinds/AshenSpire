// The Studio words section: map fields that skip `$note`, draw nested groups and save one word.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { FormatJsonLike } from '../tools/score-studio/contentEditor/jsonText.js';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { WithMapControl } from './helpers/content-editor-map-render.mjs';

const TEXT_ENCODING = 'utf8';
const OBJECT_TYPE = 'object';
const FIXTURE = readFixture('content-editor-studio-words.json');
const AREA_TEXT = readFixtureText(FIXTURE.areaFile);
const SECTION = EDITOR_CONFIG.sections.find((section) => section.id === FIXTURE.sectionId);
const [WORDS_FIELD] = SECTION.fields;
const CLASSES = UI_CONFIG.classes;
const INPUT_EVENT = 'input';
const NAME_INDEX = 0;
const CONTROL_INDEX = 1;

function readFixtureText(fileName)
{
    return readFileSync(new URL(`./fixtures/${fileName}`, import.meta.url), TEXT_ENCODING);
}

function readFixture(fileName)
{
    return JSON.parse(readFixtureText(fileName));
}

function valueAt(value, path)
{
    return path.reduce((node, key) => node[key], value);
}

function hasClass(element, className)
{
    return element.className.split(' ').includes(className);
}

// The rows of a map that are named lines or groups, keyed by the name they show.
function namedChildren(rows)
{
    const named = rows.children.filter((child) =>
    {
        return hasClass(child, CLASSES.row) || hasClass(child, CLASSES.mapGroup);
    });
    return new Map(named.map((child) => [child.children[NAME_INDEX].textContent, child]));
}

function lineAt(control, path)
{
    let line = null;
    let rows = control;
    for (const key of path)
    {
        line = namedChildren(rows).get(key);
        rows = line.children[CONTROL_INDEX];
    }
    return line;
}

function wordInput(control, path)
{
    const wording = lineAt(control, path).children[CONTROL_INDEX];
    return wording.children[NAME_INDEX];
}

function typeWord(
    control,
    path,
    text,
)
{
    const input = wordInput(control, path);
    input.value = text;
    input.dispatchEvent(new Event(INPUT_EVENT));
}

function allNames(rows)
{
    const named = namedChildren(rows);
    const nested = [...named.values()]
        .filter((line) => hasClass(line, CLASSES.mapGroup))
        .flatMap((line) => allNames(line.children[CONTROL_INDEX]));
    return [
        ...named.keys(),
        ...nested,
    ];
}

function notesOf(value)
{
    if (!value || typeof value !== OBJECT_TYPE)
    {
        return [];
    }
    const own = value[FIXTURE.skippedKey];
    const nested = Object.values(value).flatMap(notesOf);
    return [
        own,
        ...nested,
    ].filter(Boolean);
}

test('skipKeys leaves $note out of the drawn words and keeps it when a word is saved', () =>
{
    const area = JSON.parse(AREA_TEXT);
    const notesBefore = notesOf(area);
    WithMapControl(
        WORDS_FIELD,
        area,
        (control, changes) =>
        {
            assert.ok(!allNames(control).includes(FIXTURE.skippedKey));
            typeWord(
                control,
                FIXTURE.topWord.path,
                FIXTURE.topWord.text,
            );
            const saved = changes.at(-1);
            assert.equal(valueAt(saved, FIXTURE.topWord.path), FIXTURE.topWord.text);
            assert.deepEqual(notesOf(saved), notesBefore);
        },
    );
});

test('a nested group draws as a sub-map with its own note as the hint', () =>
{
    const area = JSON.parse(AREA_TEXT);
    WithMapControl(
        WORDS_FIELD,
        area,
        (control) =>
        {
            const group = lineAt(control, FIXTURE.nestedGroup.path);
            assert.ok(hasClass(group, CLASSES.mapGroup));
            assert.equal(group.title, FIXTURE.nestedGroup.note);
            const subMap = group.children[CONTROL_INDEX];
            const [note] = subMap.children;
            assert.ok(hasClass(note, CLASSES.mapNote));
            assert.equal(note.textContent, FIXTURE.nestedGroup.note);
        },
    );
});

test('editing one word saves the area byte for byte apart from that value', () =>
{
    const area = JSON.parse(AREA_TEXT);
    const { path, text, before, after } = FIXTURE.nestedWord;
    WithMapControl(
        WORDS_FIELD,
        area,
        (control, changes) =>
        {
            typeWord(
                control,
                path,
                text,
            );
            const saved = FormatJsonLike(
                AREA_TEXT,
                changes.at(-1),
                UI_CONFIG.sizes.jsonIndent,
            );
            assert.equal(saved, AREA_TEXT.replace(before, after));
        },
    );
});

// A store over the sample area alone, listed as the one file of the section's folder.
function areaStore()
{
    const root = JSON.parse(AREA_TEXT);
    return {
        api: {
            ListFolder: async () => [FIXTURE.areaFile],
        },
        NewNamesIn: () => [],
        FolderFiles: ContentStore.prototype.FolderFiles,
        Load: async () => root,
        Root: () => root,
    };
}

test('a fixed folder section offers neither Where used nor Delete for an area file', async () =>
{
    const entries = await LoadEntries(
        SECTION,
        EDITOR_CONFIG.fieldSets,
        areaStore(),
    );
    assert.deepEqual(entries.map((entry) => entry.key), [FIXTURE.areaFile]);
    const [area] = entries;
    assert.equal(area.hasId, false);
    assert.equal(area.Remove, null);
});
