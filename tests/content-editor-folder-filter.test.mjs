// A folder with a filter in the editor config lists only the sheets that pass, so the Enemies
// form never opens a player sheet. Fixture sheets only.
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
const EDITOR_CONFIG = fileURLToPath(
    new URL('../tools/score-studio/contentEditor/contentEditor.json', import.meta.url),
);

function folderApi()
{
    return {
        ListFolder: async () => Object.keys(SHEETS),
        ReadFile: async (path) => `${JSON.stringify(SHEETS[path.split('/').at(-1)], null, INDENT)}\n`,
    };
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
    const store = new ContentStore(folderApi(), INDENT, () => {}, { [FOLDER]: FILTER });
    const files = await store.FolderFiles(FOLDER);
    assert.deepEqual(files, [`${FOLDER}/boss.json`, `${FOLDER}/grunt.json`]);
    const ids = store.FolderValues(FOLDER).map(value => value.id);
    assert.ok(!ids.includes('hero'));
    assert.deepEqual([...ids].sort(), ['boss', 'grunt']);
});

test('a folder with no filter lists every sheet', async () =>
{
    const store = new ContentStore(folderApi(), INDENT, () => {});
    assert.equal((await store.FolderFiles(FOLDER)).length, 3);
});

test('the Enemies section folder is filtered by the enemy flag in the editor config', () =>
{
    const config = JSON.parse(readFileSync(EDITOR_CONFIG, 'utf8'));
    const enemies = config.sections.find(section => section.id === 'enemies');
    const filter = config.folderFilters[enemies.folder];
    assert.deepEqual(filter, { field: 'tags', includes: 'character.enemy' });
});
