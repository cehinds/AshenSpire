// A non-default Studio project never writes the game's files: its Game content edits stay in the
// workspace draft (the project snapshot) and the write guard answers no. Values are in the fixture.
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import navConfig from '../tools/score-studio/studio/workspace/config/nav.json' with { type: 'json' };
import guardConfig from '../tools/score-studio/studio/projectWriteGuard.json' with { type: 'json' };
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
const { source: sourceConfig } = navConfig;
const sourceFile = `${sourceConfig.editableRoots[0]}${cases.sourceFileName}`
    + sourceConfig.editableExtension;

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
    const guard = await import('../tools/score-studio/studio/projectWriteGuard.js');
    const previous = StudioUi.projectSession;
    try
    {
        for (const writer of cases.writers)
        {
            StudioUi.projectSession = null;
            assert.equal(guard.RunGameWrite(writer.id, () => cases.ran), cases.ran);
            StudioUi.projectSession = { IsDefault: () => true };
            assert.equal(guard.WritesToGame(writer.id), true);
            StudioUi.projectSession = { IsDefault: () => false };
            assert.equal(guard.WritesToGame(writer.id), false);
            assert.equal(guard.KeepsEditsInProject(writer.id), writer.keeps);
            assert.equal(
                guard.RunGameWrite(writer.id, () => cases.ran, () => cases.refused),
                writer.refuses
                    ? cases.refused
                    : undefined,
            );
        }
    }
    finally
    {
        StudioUi.projectSession = previous;
    }
});

async function loadGuarded()
{
    globalThis.localStorage ||= {
        getItem: () => null,
        setItem() {},
        removeItem() {},
    };
    const { StudioUi } = await import('../tools/score-studio/studio/studioState.js');
    const { SaveSourceText } = await import(
        '../tools/score-studio/studio/workspace/nav/sourceFiles.js'
    );
    return {
        StudioUi,
        SaveSourceText,
    };
}

async function saveSourceAs(isDefault)
{
    const { StudioUi, SaveSourceText } = await loadGuarded();
    const previous = StudioUi.projectSession;
    const realFetch = globalThis.fetch;
    const requests = [];
    StudioUi.projectSession = { IsDefault: () => isDefault };
    globalThis.fetch = async (url, options = {}) =>
    {
        requests.push(options.method);
        return new Response(
            cases.savedBody,
            { status: cases.probeStatus },
        );
    };
    try
    {
        const outcome = await SaveSourceText(
            sourceFile,
            cases.editedText,
        );
        return {
            outcome,
            requests,
        };
    }
    finally
    {
        globalThis.fetch = realFetch;
        StudioUi.projectSession = previous;
    }
}

test(testNames.sourceFilesRefused, async () =>
{
    const { outcome, requests } = await saveSourceAs(false);
    assert.ok(outcome.problem);
    assert.deepEqual(requests, []);
});

test(testNames.sourceFilesDefault, async () =>
{
    const { requests } = await saveSourceAs(true);
    assert.equal(requests.length, 1);
});

function sourceTexts(folder)
{
    return readdirSync(
        new URL(`${cases.rootFromTests}${folder}`, import.meta.url),
        {
            withFileTypes: true,
            recursive: true,
        },
    )
        .filter(entry => entry.isFile() && entry.name.endsWith(cases.sourceSuffix))
        .map(entry => readFileSync(join(entry.parentPath, entry.name), cases.encoding));
}

test(testNames.registryWalk, () =>
{
    const routes = Object.entries(guardConfig.routes)
        .filter(([key]) => key !== cases.noteKey)
        .map(([, route]) => route);
    const sources = sourceTexts(cases.sourceFolder).join(cases.joiner);
    const registered = Object.keys(guardConfig.writers).sort();
    assert.deepEqual(
        registered,
        cases.writers.map(writer => writer.id).sort(),
    );
    for (const id of registered)
    {
        const writer = guardConfig.writers[id];
        assert.ok(writer[cases.noteKey], id);
        assert.ok(routes.includes(writer.inProject), id);
        assert.ok(sources.includes(`${cases.usePrefix}${id}`), id);
    }
});
