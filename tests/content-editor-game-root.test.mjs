// The {gameRoot} token is filled in path fields at any depth of a section, not only at the top.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import FIXTURE from './fixtures/content-editor-game-root.json' with { type: 'json' };
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';


test(FIXTURE.titles.fills, () =>
{
    const [top, joined] = ResolveSections(FIXTURE.editorConfig);
    assert.equal(top.file, FIXTURE.expected.top.file);
    assert.equal(top.folder, FIXTURE.expected.top.folder);
    assert.equal(joined.join.homes.piece.file, FIXTURE.expected.pieceFile);
    assert.equal(joined.join.homes.list[0].file, FIXTURE.expected.listFile);
});

test(FIXTURE.titles.kept, () =>
{
    const [top] = ResolveSections(FIXTURE.editorConfig);
    assert.equal(top.label, FIXTURE.editorConfig.sections[0].label);
});
