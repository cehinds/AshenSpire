// The Code view's file for a record: a built-in record the explorer does not list still has one,
// for Follow, Go to JSON and Peek alike.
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
const { RegisterBuiltinRecords } = await import(`${ROOT}workspace/kinds/kindRecords.js`);
const { FileOfRecord } = await import(`${ROOT}workspace/code/codeRecordFile.js`);
const { RecordFile } = await import(`${ROOT}workspace/nav/navCode.js`);

const BUILT_IN = {
    id: 'fixture.builtin',
    name: 'Fixture built-in',
};

test('a built-in record has a file though the explorer does not list it', () =>
{
    RegisterBuiltinRecords('classes', () => [BUILT_IN]);
    const file = FileOfRecord('class', BUILT_IN.id);
    assert.equal(file.kind, 'class');
    assert.equal(file.ref, BUILT_IN.id);
    assert.deepEqual(RecordFile('class', BUILT_IN.id), file);
});

test('a record that does not exist has no file', () =>
{
    assert.equal(FileOfRecord('class', 'fixture.missing'), undefined);
});
