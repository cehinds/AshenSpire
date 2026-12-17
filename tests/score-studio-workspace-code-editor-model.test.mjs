// The one editor model of a file's JSON (Code tab and Peek): the base is the committed text the
// shown text came from, with no draft a view refreshes when the record changes, and with a draft
// the conflict check catches the change. A silent overwrite fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const STORE = new Map();
globalThis.localStorage ??= {
    getItem: key => STORE.get(key) ?? null,
    setItem: (key, value) => STORE.set(key, String(value)),
    removeItem: key => STORE.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
const ROOT = '../tools/score-studio/studio/';
await import(`${ROOT}cardEdit.js`);
const { state } = await import(`${ROOT}studioState.js`);
const { IsStale } = await import(`${ROOT}workspace/code/codeApply.js`);
const { DocumentOf } = await import(`${ROOT}workspace/code/codeDocuments.js`);
const { LoadShown, NeedsRefresh, RecordEdit } = await import(
    `${ROOT}workspace/code/codeEditorModel.js`
);
const { DraftOf, ResetCodeState } = await import(`${ROOT}workspace/code/codeState.js`);

const CARD = {
    id: 'fixture.model',
    name: 'Before',
    effects: [],
};
const FILE = {
    kind: 'card',
    ref: CARD.id,
    path: 'cards/fixture.model.json',
    name: 'fixture.model.json',
};

function openWithChangedRecord()
{
    ResetCodeState();
    state.cards = [{ ...CARD }];
    const shown = LoadShown(FILE);
    state.cards[0].name = 'Changed in the Inspector';
    return shown;
}

test('the record changing before the first keystroke is never silently overwritten', () =>
{
    const shown = openWithChangedRecord();
    assert.equal(NeedsRefresh(FILE, shown), true);
    RecordEdit(FILE, shown, `${shown.text} `);
    assert.equal(IsStale(FILE, DocumentOf(FILE).text), true);
});

test('with no draft a view refreshes to the changed record and then edits from it', () =>
{
    const shown = openWithChangedRecord();
    assert.equal(NeedsRefresh(FILE, shown), true);
    const reloaded = LoadShown(FILE);
    assert.ok(reloaded.text.includes('Changed in the Inspector'));
    RecordEdit(FILE, reloaded, `${reloaded.text} `);
    assert.equal(IsStale(FILE, DocumentOf(FILE).text), false);
    assert.notEqual(DraftOf(FILE.path), undefined);
});

test('with a draft the view keeps it and does not refresh over it', () =>
{
    const shown = openWithChangedRecord();
    RecordEdit(FILE, shown, `${shown.text} `);
    assert.equal(NeedsRefresh(FILE, shown), false);
    assert.equal(LoadShown(FILE).text, `${shown.text} `);
});

test('Code empty-state message spans across both gutter and editor grid columns', () =>
{
    const css = readFileSync(
        new URL('../tools/score-studio/studio/workspace/code/codeDiff.css', import.meta.url),
        'utf8',
    );
    assert.match(css, /\.code-editor\s*>\s*\.empty\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
});
