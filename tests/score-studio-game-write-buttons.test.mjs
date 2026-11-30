// One list names every button that writes the game's files; web mode and non-default
// projects both hide exactly that list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const bootTable = JSON.parse(read('tools/score-studio/studio/boot.json'));
const projectUi = JSON.parse(read('tools/score-studio/projects/projectUi.json'));
const requiredIds = [
    'btn-weights-save',
    'btn-weights-export-game',
    'btn-export-repo',
    'btn-save-art',
    'btn-decks-save-repo',
    'btn-subclass-export',
];

test('the game-write button list is one list holding every writing button', () =>
{
    for (const id of requiredIds)
    {
        assert.ok(bootTable.gameWriteButtonIds.includes(id), id);
    }
    const html = read('tools/score-studio/index.html');
    for (const id of bootTable.gameWriteButtonIds)
    {
        assert.ok(html.includes(`id="${id}"`), `${id} is in index.html`);
    }
});

test('no second list of game-write buttons is kept in code or in the project config', () =>
{
    assert.equal(projectUi.gameWriteButtonIds, undefined);
    assert.equal(bootTable.webMode.hiddenButtonIds, undefined);
    const persistence = read('tools/score-studio/studio/scoringPersistence.js');
    assert.equal(persistence.includes('WEIGHTS_REPO_BUTTON_IDS'), false);
    const projectCode = read('tools/score-studio/projects/projectUi.js');
    assert.ok(projectCode.includes('bootTable.gameWriteButtonIds'));
    assert.ok(read('tools/score-studio/studio/boot.js').includes('bootTable.gameWriteButtonIds'));
});
