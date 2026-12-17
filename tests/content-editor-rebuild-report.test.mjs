// A saved balance file whose generated copy could not be rebuilt reports that, and stays saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OpenFileStore } from '../tools/score-studio/contentEditor/openFileStore.js';

const PATH = 'games/ashenspire/content/balanceExample.json';
const INDENT = 2;
const REBUILD_ERROR = 'Saved, but the generated files were not rebuilt: build failed';

function storeWith(saveResult)
{
    const api = {
        ReadFile: async () => '{\n  "value": 1\n}\n',
        SaveFile: async () => saveResult,
    };
    return new OpenFileStore(
        PATH,
        api,
        INDENT,
        () => undefined,
    );
}

test('a save whose rebuild failed is saved and carries the rebuild error', async () =>
{
    const store = storeWith({
        ok: true,
        rebuildError: REBUILD_ERROR,
    });
    const value = await store.Load();
    value.value = 2;
    store.MarkChanged();
    const result = await store.SaveNow();
    assert.equal(result.saved, true);
    assert.equal(result.rebuildError, REBUILD_ERROR);
    assert.equal(store.dirty, false);
});

test('a save with a clean rebuild carries no rebuild error', async () =>
{
    const store = storeWith({ ok: true });
    const value = await store.Load();
    value.value = 2;
    store.MarkChanged();
    const result = await store.SaveNow();
    assert.equal(result.saved, true);
    assert.equal(result.rebuildError, null);
});
