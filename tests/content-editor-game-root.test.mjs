// The {gameRoot} token is filled in path fields at any depth of a section, not only at the top.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';

const FIXTURE = JSON.parse(
    readFileSync(new URL('./fixtures/content-editor-game-root.json', import.meta.url), 'utf8'),
);

test('gameRoot fills top-level and nested path fields', () =>
{
    const [top, joined] = ResolveSections(FIXTURE.editorConfig);
    assert.equal(top.file, FIXTURE.expected.top.file);
    assert.equal(top.folder, FIXTURE.expected.top.folder);
    assert.equal(joined.join.homes.piece.file, FIXTURE.expected.pieceFile);
    assert.equal(joined.join.homes.list[0].file, FIXTURE.expected.listFile);
});

test('gameRoot is left in text that is not a path field', () =>
{
    const [top] = ResolveSections(FIXTURE.editorConfig);
    assert.equal(top.label, FIXTURE.editorConfig.sections[0].label);
});
