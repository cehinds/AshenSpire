// A floating popup (Peek, References) gives Escape to an open dialog: it closes only when no
// kit modal is open, so the stale-conflict modal can be cancelled.
import test from 'node:test';
import assert from 'node:assert/strict';

const STORE = new Map();
globalThis.localStorage ??= {
    getItem: key => STORE.get(key) ?? null,
    setItem: (key, value) => STORE.set(key, String(value)),
    removeItem: key => STORE.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
const ROOT = '../tools/score-studio/studio/workspace/';
await import('../tools/score-studio/studio/cardEdit.js');
const { ClosesPopup } = await import(`${ROOT}nav/navPopup.js`);
const { IsModalOpen } = await import(`${ROOT}kit/modal.js`);

const ESCAPE = { key: 'Escape' };
const OTHER = { key: 'a' };

test('Escape closes an open popup when no dialog is open', () =>
{
    assert.equal(ClosesPopup(ESCAPE, true, false), true);
});

test('Escape leaves the popup alone while a dialog is open', () =>
{
    assert.equal(ClosesPopup(ESCAPE, true, true), false);
});

test('other keys, or no popup, never close it', () =>
{
    assert.equal(ClosesPopup(OTHER, true, false), false);
    assert.equal(ClosesPopup(ESCAPE, false, false), false);
});

test('no dialog is open at rest', () =>
{
    assert.equal(IsModalOpen(), false);
});
