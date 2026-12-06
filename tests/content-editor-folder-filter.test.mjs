// A folder with a filter in the editor config lists only the sheets that pass, so the Enemies
// form never opens a player sheet. The flag is read after template inheritance. Fixture sheets
// and templates only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { MatchesFilter } from '../tools/score-studio/contentEditor/entryFilter.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';

const INDENT = UI_CONFIG.sizes.jsonIndent;
const FOLDER = 'fixture/characters';
const ENEMY_FLAG = 'fixture.enemy';
const FILTER = {
    field: 'tags',
    includes: ENEMY_FLAG,
};
const SHEETS = {
    'grunt.json': { id: 'grunt', tags: [ENEMY_FLAG, 'fixture.minion'] },
    'hero.json': { id: 'hero', tags: ['fixture.player'] },
    'boss.json': { id: 'boss', tags: [ENEMY_FLAG] },
};
const TEMPLATED_SHEETS = {
    'grunt.json': { id: 'grunt', extends: 'minion' },
    'hero.json': { id: 'hero', tags: ['fixture.player'] },
    'walker.json': { id: 'walker', extends: 'bystander' },
};
const TEMPLATES_FILE = 'fixture/templates.json';
const TEMPLATE_KIND = 'sheets';
const TEMPLATES = {
    idPattern: '^[a-z]+$',
    messages: {},
    kinds: {
        [TEMPLATE_KIND]: {
            keyField: 'id',
            templates: {
                minion: { tags: [ENEMY_FLAG, 'fixture.minion'] },
                bystander: { tags: ['fixture.player'] },
            },
        },
    },
};
const TEMPLATED_FILTER = {
    ...FILTER,
    templates: TEMPLATE_KIND,
};
const EDITOR_CONFIG = fileURLToPath(
    new URL('../tools/score-studio/contentEditor/contentEditor.json', import.meta.url),
);

function folderApi(sheets)
{
    return {
        ListFolder: async () => Object.keys(sheets),
        ReadFile: async (path) =>
        {
            const value = path === TEMPLATES_FILE
                ? TEMPLATES
                : sheets[path.split('/').at(-1)];
            return `${JSON.stringify(value, null, INDENT)}\n`;
        },
    };
}

function templatedStore(sheets)
{
    return new ContentStore(
        folderApi(sheets),
        INDENT,
        () => {},
        { [FOLDER]: TEMPLATED_FILTER },
        { file: TEMPLATES_FILE },
    );
}

test('the filter matches a list that holds a value, or a field that equals one', () =>
{
    assert.equal(MatchesFilter({ tags: ['a', 'b'] }, { field: 'tags', includes: 'b' }), true);
    assert.equal(MatchesFilter({ tags: ['a'] }, { field: 'tags', includes: 'b' }), false);
    assert.equal(MatchesFilter({}, { field: 'tags', includes: 'b' }), false);
    assert.equal(MatchesFilter({ meta: { kind: 'x' } }, { field: 'meta.kind', equals: 'x' }), true);
    assert.equal(MatchesFilter({ meta: { kind: 'y' } }, { field: 'meta.kind', equals: 'x' }), false);
    assert.equal(MatchesFilter({ anything: 1 }, undefined), true);
});

test('a filtered folder lists only the sheets that pass, by file list and by open values', async () =>
{
    const store = new ContentStore(folderApi(SHEETS), INDENT, () => {}, { [FOLDER]: FILTER });
    const files = await store.FolderFiles(FOLDER);
    assert.deepEqual(files, [`${FOLDER}/boss.json`, `${FOLDER}/grunt.json`]);
    const ids = store.FolderValues(FOLDER).map(value => value.id);
    assert.deepEqual([...ids].sort(), ['boss', 'grunt']);
});

test('a folder with no filter lists every sheet', async () =>
{
    const store = new ContentStore(folderApi(SHEETS), INDENT, () => {});
    assert.equal((await store.FolderFiles(FOLDER)).length, 3);
});

test('a sheet that inherits the flag from its template stays listed; player sheets stay out', async () =>
{
    const store = templatedStore(TEMPLATED_SHEETS);
    assert.deepEqual(await store.FolderFiles(FOLDER), [`${FOLDER}/grunt.json`]);
    assert.deepEqual(store.FolderValues(FOLDER).map(value => value.id), ['grunt']);
});

test('a new entry made from a template stays listed', async () =>
{
    const store = templatedStore(TEMPLATED_SHEETS);
    store.CreateFile(`${FOLDER}/fresh.json`, { id: 'fresh', extends: 'minion' });
    store.CreateFile(`${FOLDER}/other.json`, { id: 'other', extends: 'bystander' });
    const files = await store.FolderFiles(FOLDER);
    assert.ok(files.includes(`${FOLDER}/fresh.json`));
    assert.ok(!files.includes(`${FOLDER}/other.json`));
});

test('the Enemies folder is filtered by the enemy flag, read through its templates kind', () =>
{
    const config = JSON.parse(readFileSync(EDITOR_CONFIG, 'utf8'));
    const enemies = config.sections.find(section => section.id === 'enemies');
    assert.deepEqual(config.folderFilters[enemies.folder], {
        field: 'tags',
        includes: 'character.enemy',
        templates: enemies.templates,
    });
});
