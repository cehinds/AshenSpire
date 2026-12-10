// A non-default Studio project never writes the game's files: its Game content edits stay in the
// workspace draft (the project snapshot) and the write guard answers no. Values are in the fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/score-studio-project-write-guard.json' with { type: 'json' };
import apiConfig from '../tools/score-studio/contentEditor/contentApi.json' with { type: 'json' };
import {
    ContentApi,
} from '../tools/score-studio/contentEditor/contentApi.js';
import {
    OfflineContentApi,
    OpenContentApi,
} from '../tools/score-studio/contentEditor/offlineContentApi.js';

const { testNames } = cases;

function memoryDrafts(stored)
{
    return {
        Has: (path) => Object.hasOwn(stored, path),
        Paths: () => Object.keys(stored),
        Read: (path) => stored[path],
        Write: (path, text) =>
        {
            stored[path] = text;
        },
    };
}

async function withAnsweringServer(run)
{
    const realFetch = globalThis.fetch;
    const requests = [];
    globalThis.fetch = async (url, options = {}) =>
    {
        requests.push({
            url: String(url),
            method: options.method ?? cases.readOnlyMethod,
        });
        return new Response(
            cases.probeBody,
            { status: cases.probeStatus },
        );
    };
    try
    {
        await run(requests);
    }
    finally
    {
        globalThis.fetch = realFetch;
    }
}

test(testNames.forcedOffline, async () =>
{
    await withAnsweringServer(async (requests) =>
    {
        const stored = {};
        const api = await OpenContentApi(
            apiConfig,
            memoryDrafts(stored),
            undefined,
            true,
        );
        assert.ok(api instanceof OfflineContentApi);
        await api.SaveFile(
            cases.filePath,
            cases.editedText,
            cases.baseText,
        );
        assert.equal(stored[cases.filePath], cases.editedText);
        const writes = requests.filter(request => request.method !== cases.readOnlyMethod);
        assert.deepEqual(writes, []);
    });
});

test(testNames.serverControl, async () =>
{
    await withAnsweringServer(async () =>
    {
        const api = await OpenContentApi(
            apiConfig,
            memoryDrafts({}),
        );
        assert.ok(api instanceof ContentApi);
        assert.ok(!(api instanceof OfflineContentApi));
    });
});

test(testNames.guardFollowsProject, async () =>
{
    globalThis.localStorage ||= {
        getItem: () => null,
        setItem() {},
        removeItem() {},
    };
    const { StudioUi } = await import('../tools/score-studio/studio/studioState.js');
    const { GameWritesAllowed } = await import(
        '../tools/score-studio/studio/projectWriteGuard.js'
    );
    const previous = StudioUi.projectSession;
    try
    {
        StudioUi.projectSession = null;
        assert.equal(GameWritesAllowed(), true);
        StudioUi.projectSession = { IsDefault: () => true };
        assert.equal(GameWritesAllowed(), true);
        StudioUi.projectSession = { IsDefault: () => false };
        assert.equal(GameWritesAllowed(), false);
    }
    finally
    {
        StudioUi.projectSession = previous;
    }
});
