// Score Studio's own words live in tools/score-studio/studioText/*.json.
// Every key the page or code names resolves, every group has a $note, and the page filler works.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApplyStudioText, StudioText, StudioTextAreas } from '../tools/score-studio/studioText.js';
import { LookUpPath } from '../src/model/valuePath.js';

const PARENT_DIR = '..';
const STUDIO_DIR_NAME = 'tools/score-studio';
const STUDIO_PAGE_NAME = 'index.html';
const UI_TABLE_DIR_NAME = 'studio';
const TEXT_ENCODING = 'utf8';
const STRING_TYPE = 'string';
const OBJECT_TYPE = 'object';
const KEY_CAPTURE_GROUP = 1;
const NO_CHILDREN = 0;
const ONE_CHILD = 1;
const SELECTOR_TEXT = '[data-text]';
const SELECTOR_TEXT_END = '[data-text-end]';
const SELECTOR_TEXT_TITLE = '[data-text-title]';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), PARENT_DIR);
const STUDIO_DIR = join(ROOT, STUDIO_DIR_NAME);
const STUDIO_PAGE = join(STUDIO_DIR, STUDIO_PAGE_NAME);
const UI_TABLE_DIR = join(STUDIO_DIR, UI_TABLE_DIR_NAME);
const UI_TABLE_EXTENSION = '.json';
const TEXT_KEY_FIELD = /Key$/;
const SKIPPED_DIRECTORIES = Object.freeze(
    [
        'contentEditor',
        'studioText',
    ],
);
const PAGE_KEY_PATTERN = /\bdata-text(?:-end|-title|-aria-label|-placeholder|-value)?="([^"]+)"/g;
const CODE_KEY_PATTERN = /\bStudioText\(\s*'([^']+)'/g;
const NOTE_KEY = '$note';
const SCRIPT_EXTENSION = '.js';
const EMPTY_TABLE_KEYS = Object.freeze([]);
const FillCase = Object.freeze(
    {
        key: 'menus.topbar.title',
        missingKey: 'menus.topbar.noSuchKey',
    },
);

function studioScripts(directory)
{
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    {
        const path = join(directory, entry.name);
        if (entry.isDirectory())
        {
            return SKIPPED_DIRECTORIES.includes(entry.name)
                ? []
                : studioScripts(path);
        }
        return entry.name.endsWith(SCRIPT_EXTENSION)
            ? [path]
            : [];
    });
}

function keysIn(text, pattern)
{
    return [...text.matchAll(pattern)].map((match) => match[KEY_CAPTURE_GROUP]);
}

// Every string a UI table holds under a field named ...Key, at any depth.
function tableTextKeys(value)
{
    if (Array.isArray(value))
    {
        return value.flatMap(tableTextKeys);
    }
    if (!value || typeof value !== OBJECT_TYPE)
    {
        return EMPTY_TABLE_KEYS;
    }
    return Object.entries(value).flatMap(([field, fieldValue]) =>
    {
        return TEXT_KEY_FIELD.test(field) && typeof fieldValue === STRING_TYPE
            ? [fieldValue]
            : tableTextKeys(fieldValue);
    });
}

function uiTablePaths()
{
    return readdirSync(UI_TABLE_DIR)
        .filter((name) => name.endsWith(UI_TABLE_EXTENSION))
        .map((name) => join(UI_TABLE_DIR, name));
}

function assertKeyResolves(key, where)
{
    const { found, value } = LookUpPath(StudioTextAreas(), key);
    const resolvesToText = found && typeof value === STRING_TYPE;
    assert.ok(resolvesToText, `${where} names Studio text "${key}"`);
}

function assertGroupsNoted(group, path)
{
    assert.equal(
        typeof group[NOTE_KEY],
        STRING_TYPE,
        `${path} has a $note`,
    );
    for (const [name, value] of Object.entries(group))
    {
        if (value && typeof value === OBJECT_TYPE)
        {
            assertGroupsNoted(value, `${path}.${name}`);
        }
    }
}

// A page element with just what ApplyStudioText touches.
function fakeElement(dataset, childElementCount = NO_CHILDREN)
{
    return {
        dataset,
        childElementCount,
        textContent: '',
        attributes: {},
        added: [],
        prepend(text)
        {
            this.added.unshift(text);
        },
        append(text)
        {
            this.added.push(text);
        },
        setAttribute(name, value)
        {
            this.attributes[name] = value;
        },
    };
}

function fakeRoot(bySelector)
{
    return {
        querySelectorAll: (selector) => bySelector[selector] || [],
    };
}

test('every Studio text key in index.html resolves to a string', () =>
{
    const page = readFileSync(STUDIO_PAGE, TEXT_ENCODING);
    for (const key of keysIn(page, PAGE_KEY_PATTERN))
    {
        assertKeyResolves(key, STUDIO_PAGE_NAME);
    }
});

test('every StudioText key in the Studio code resolves to a string', () =>
{
    for (const path of studioScripts(STUDIO_DIR))
    {
        const script = readFileSync(path, TEXT_ENCODING);
        for (const key of keysIn(script, CODE_KEY_PATTERN))
        {
            assertKeyResolves(key, path);
        }
    }
});

test('every text key in the Studio UI tables resolves to a string', () =>
{
    for (const path of uiTablePaths())
    {
        const table = JSON.parse(readFileSync(path, TEXT_ENCODING));
        for (const key of tableTextKeys(table))
        {
            assertKeyResolves(key, path);
        }
    }
});

test('every Studio text area and group carries a $note', () =>
{
    for (const [area, group] of Object.entries(StudioTextAreas()))
    {
        assertGroupsNoted(group, area);
    }
});

test('StudioText fills tokens and returns a missing key as written', () =>
{
    const stored = LookUpPath(StudioTextAreas(), FillCase.key);
    assert.equal(StudioText(FillCase.key), stored.value);
    assert.equal(StudioText(FillCase.missingKey), FillCase.missingKey);
});

test('ApplyStudioText fills text, leading text, trailing text and attributes', () =>
{
    const whole = fakeElement({ text: FillCase.key });
    const leading = fakeElement({ text: FillCase.key }, ONE_CHILD);
    const trailing = fakeElement({ textEnd: FillCase.key }, ONE_CHILD);
    const titled = fakeElement({ textTitle: FillCase.key });
    ApplyStudioText(fakeRoot(
        {
            [SELECTOR_TEXT]: [
                whole,
                leading,
            ],
            [SELECTOR_TEXT_END]: [trailing],
            [SELECTOR_TEXT_TITLE]: [titled],
        },
    ));
    const expected = StudioText(FillCase.key);
    assert.equal(whole.textContent, expected);
    assert.deepEqual(leading.added, [expected]);
    assert.deepEqual(trailing.added, [expected]);
    assert.equal(titled.attributes.title, expected);
});
