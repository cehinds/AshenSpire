// Every word the attribute Save As, Load, Import and Export UI reads has a text, and the
// Import / export dialog's attributes row points at methods the page provides.
import test from 'node:test';
import assert from 'node:assert/strict';
import uiConfig from '../tools/score-studio/studio/attributeTransferUi.json' with { type: 'json' };
import transferConfig from
    '../tools/score-studio/studio/attributeTransfer.json' with { type: 'json' };
import exportTable from '../tools/score-studio/importExportUi.json' with { type: 'json' };
import { SystemsText } from '../tools/score-studio/studio/kit/systemsText.js';
import { StudioText } from '../tools/score-studio/studioText.js';

const ROW_ID = 'attributes';
const METHODS = ['SaveAs', 'Load', 'Import', 'Export'];

function wordPath(word)
{
    return [uiConfig.textPath, word].join(uiConfig.pathJoin);
}

test('every word of the transfer UI has a text', () =>
{
    const leafWords = Object.values(uiConfig.words).filter(
        word => word !== uiConfig.words.problems,
    );
    const wordPaths = leafWords.map(wordPath);
    const missing = wordPaths.filter(path => SystemsText(path) === path);
    assert.deepEqual(missing, []);
});

test('every problem a read can answer with has words', () =>
{
    const problemPaths = Object.values(transferConfig.problems).map(problem => (
        [wordPath(uiConfig.words.problems), problem].join(uiConfig.pathJoin)
    ));
    const missing = problemPaths.filter(path => SystemsText(path) === path);
    assert.deepEqual(missing, []);
});

test('the toolbar menu names the four actions and each has a label', () =>
{
    assert.deepEqual(uiConfig.menu.map(item => item.action).sort(), [...METHODS].sort());
    const missing = uiConfig.menu.map(item => item.text).filter(path => (
        SystemsText(path) === path
    ));
    assert.deepEqual(missing, []);
});

test('the Import / export dialog has an attributes row with words for each action', () =>
{
    const row = exportTable.rows.find(candidate => candidate.id === ROW_ID);
    assert.ok(row);
    assert.deepEqual(row.actions.map(action => action.studioUi.method).sort(), [...METHODS].sort());
    const rowPath = `${exportTable.textBase}.rows.${ROW_ID}.label`;
    const actionPaths = row.actions.map(action => (
        `${exportTable.textBase}.actions.${action.textKey}.label`
    ));
    const missing = [rowPath, ...actionPaths].filter(path => StudioText(path) === path);
    assert.deepEqual(missing, []);
});
