// Peek's Apply goes through the same stale-record check as the Code editor: when the person does
// not allow the overwrite, nothing is applied.
import test from 'node:test';
import assert from 'node:assert/strict';

const STORE = new Map();
globalThis.localStorage ??= {
    getItem: key => STORE.get(key) ?? null,
    setItem: (key, value) => STORE.set(key, String(value)),
    removeItem: key => STORE.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
const ROOT = '../tools/score-studio/studio/';
await import(`${ROOT}cardEdit.js`);
const { ApplyPeekEdit } = await import(`${ROOT}workspace/nav/navPeek.js`);

const FILE = { path: 'fixture/peeked.json' };
const NEW_TEXT = '{"id": "one"}';

function fakeDocument(applied)
{
    return {
        writable: true,
        text: '{"id": "old"}',
        apply: (text) =>
        {
            applied.push(text);
            return { problem: '', name: 'One' };
        },
    };
}

test('a refused overwrite applies nothing', async () =>
{
    const applied = [];
    const result = await ApplyPeekEdit(FILE, fakeDocument(applied), NEW_TEXT, async () => false);
    assert.equal(result.refused, true);
    assert.deepEqual(applied, []);
});

test('an allowed apply reaches the record', async () =>
{
    const applied = [];
    const result = await ApplyPeekEdit(FILE, fakeDocument(applied), NEW_TEXT, async () => true);
    assert.equal(result.ok, true);
    assert.deepEqual(applied, [NEW_TEXT]);
});
