// A new file in the content store: unsaved until Save creates it, then normal; Revert drops it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';

const FOLDER = 'games/ashenspire/packs/core/characters';
const NEW_NAME = 'qa.newEnemy.json';
const NEW_PATH = `${FOLDER}/${NEW_NAME}`;
const INDENT = UI_CONFIG.sizes.jsonIndent;
const REFUSED_MESSAGE = 'already exists';
const NEW_VALUE = {
    id: 'qa.newEnemy',
    extends: 'minion',
};

// A ContentApi stand-in that records every save and can refuse creates as the server does.
function recordingApi({ refuseCreate = false } = {})
{
    const api = {
        sent: [],
        reads: 0,
        ReadFile: async () =>
        {
            api.reads += 1;
            return '{}\n';
        },
        SaveFile: async (path, text, baseText, create) =>
        {
            api.sent.push({
                path,
                text,
                baseText,
                create,
            });
            if (create && refuseCreate)
            {
                const error = new Error(REFUSED_MESSAGE);
                error.stale = true;
                throw error;
            }
            return { path };
        },
    };
    return api;
}

test('a new file is unsaved, listed in its folder, and its first save creates it', async () =>
{
    const api = recordingApi();
    const store = new ContentStore(api, INDENT, () => {});
    store.CreateFile(NEW_PATH, NEW_VALUE);
    assert.deepEqual(store.DirtyPaths(), [NEW_PATH]);
    assert.deepEqual(store.NewNamesIn(FOLDER), [NEW_NAME]);
    const { saved } = await store.SaveAll();
    assert.deepEqual(saved, [NEW_PATH]);
    assert.equal(api.sent[0].create, true);
    assert.deepEqual(JSON.parse(api.sent[0].text), NEW_VALUE);
    assert.deepEqual(store.NewNamesIn(FOLDER), []);
    store.Root(NEW_PATH).name = 'Renamed';
    store.MarkChanged(NEW_PATH);
    await store.SaveAll();
    assert.equal(api.sent[1].create, false);
    assert.equal(api.sent[1].baseText, api.sent[0].text);
});

test('a refused create keeps the new file unsaved and reads nothing', async () =>
{
    const api = recordingApi({ refuseCreate: true });
    const store = new ContentStore(api, INDENT, () => {});
    store.CreateFile(NEW_PATH, NEW_VALUE);
    const { refused } = await store.SaveAll();
    assert.deepEqual(refused, [REFUSED_MESSAGE]);
    assert.equal(api.reads, 0);
    assert.deepEqual(store.DirtyPaths(), [NEW_PATH]);
});

test('revert drops a new file without reading it from disk', async () =>
{
    const api = recordingApi();
    const store = new ContentStore(api, INDENT, () => {});
    store.CreateFile(NEW_PATH, NEW_VALUE);
    const reverted = await store.RevertAll();
    assert.deepEqual(reverted, [NEW_PATH]);
    assert.equal(api.reads, 0);
    assert.deepEqual(store.DirtyPaths(), []);
    assert.deepEqual(store.NewNamesIn(FOLDER), []);
});
