// Every word the attribute Save As, Load, Import and Export UI reads has a text, and the
// Import / export dialog's attributes row points at methods the page provides.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-transfer-ui-config.json' with { type: 'json' };
import uiConfig from '../tools/score-studio/studio/attributeTransferUi.json' with { type: 'json' };
import transferConfig from
    '../tools/score-studio/studio/attributeTransfer.json' with { type: 'json' };
import exportTable from '../tools/score-studio/importExportUi.json' with { type: 'json' };
import { SystemsText } from '../tools/score-studio/studio/kit/systemsText.js';
import { StudioText } from '../tools/score-studio/studioText.js';

function wordPath(word)
{
    return [uiConfig.textPath, word].join(uiConfig.pathJoin);
}

test(fixture.names.words, () =>
{
    const leafWords = Object.values(uiConfig.words).filter(
        word => word !== uiConfig.words.problems,
    );
    const wordPaths = leafWords.map(wordPath);
    const missing = wordPaths.filter(path => SystemsText(path) === path);
    assert.deepEqual(missing, []);
});

test(fixture.names.problems, () =>
{
    const problemPaths = Object.values(transferConfig.problems).map(problem => (
        [wordPath(uiConfig.words.problems), problem].join(uiConfig.pathJoin)
    ));
    const missing = problemPaths.filter(path => SystemsText(path) === path);
    assert.deepEqual(missing, []);
});

test(fixture.names.menu, () =>
{
    assert.deepEqual(uiConfig.menu.map(item => item.action).sort(), [...fixture.methods].sort());
    const missing = uiConfig.menu.map(item => item.text).filter(path => (
        SystemsText(path) === path
    ));
    assert.deepEqual(missing, []);
});

test(fixture.names.dialog, () =>
{
    const row = exportTable.rows.find(candidate => candidate.id === fixture.rowId);
    assert.ok(row);
    assert.deepEqual(row.actions.map(action => action.studioUi.method).sort(), [...fixture.methods].sort());
    const rowPath = fixture.rowTextPath
        .replace(fixture.tokens.base, exportTable.textBase)
        .replace(fixture.tokens.row, fixture.rowId);
    const actionPaths = row.actions.map(action => (
        fixture.actionTextPath
            .replace(fixture.tokens.base, exportTable.textBase)
            .replace(fixture.tokens.key, action.textKey)
    ));
    const missing = [rowPath, ...actionPaths].filter(path => StudioText(path) === path);
    assert.deepEqual(missing, []);
});
