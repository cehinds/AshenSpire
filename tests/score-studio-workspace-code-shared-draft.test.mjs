// One draft per file: a change made in one editor reaches the others, and an apply of text that
// is no longer the draft is refused, so Peek's edits survive a Ctrl+S in the Code view.
import test from 'node:test';
import assert from 'node:assert/strict';

const STORE = new Map();
globalThis.localStorage ??= {
    getItem: key => STORE.get(key) ?? null,
    setItem: (key, value) => STORE.set(key, String(value)),
    removeItem: key => STORE.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
const ROOT = '../tools/score-studio/studio/workspace/code/';
await import('../tools/score-studio/studio/cardEdit.js');
const { ApplyEdit } = await import(`${ROOT}codeApply.js`);
const {
    DraftOf,
    OnDraftChange,
    ResetCodeState,
    SetDraft,
} = await import(`${ROOT}codeState.js`);

const FILE = { path: 'fixture/shared.json' };
const STALE_CODE_TEXT = '{"id": "code"}';
const PEEK_TEXT = '{"id": "peek"}';

function fakeDocument(applied)
{
    return {
        writable: true,
        text: '{"id": "old"}',
        apply: (text) =>
        {
            applied.push(text);
            return { problem: '', name: 'Shared' };
        },
    };
}

test('a draft change is announced to every editor of the file', () =>
{
    ResetCodeState();
    const heard = [];
    const stop = OnDraftChange((path, text) => heard.push([path, text]));
    SetDraft(FILE.path, PEEK_TEXT);
    SetDraft(FILE.path, null);
    stop();
    assert.deepEqual(heard, [[FILE.path, PEEK_TEXT], [FILE.path, null]]);
});

test('Ctrl+S in Code with older text does not apply it over Peek\'s draft', () =>
{
    ResetCodeState();
    const applied = [];
    SetDraft(FILE.path, PEEK_TEXT);
    const stale = ApplyEdit(FILE, fakeDocument(applied), STALE_CODE_TEXT);
    assert.equal(stale.ok, false);
    assert.equal(stale.stale, true);
    assert.deepEqual(applied, []);
    assert.equal(DraftOf(FILE.path), PEEK_TEXT);
    const current = ApplyEdit(FILE, fakeDocument(applied), PEEK_TEXT);
    assert.equal(current.ok, true);
    assert.deepEqual(applied, [PEEK_TEXT]);
});

test('closing a tab that holds a draft tells the other editors it is gone', async () =>
{
    const { CloseTab, OpenTab } = await import(`${ROOT}codeState.js`);
    ResetCodeState();
    OpenTab(FILE);
    SetDraft(FILE.path, PEEK_TEXT);
    const heard = [];
    const stop = OnDraftChange((path, text) => heard.push([path, text]));
    CloseTab(FILE.path);
    stop();
    assert.deepEqual(heard, [[FILE.path, null]]);
    assert.equal(DraftOf(FILE.path), undefined);
});
