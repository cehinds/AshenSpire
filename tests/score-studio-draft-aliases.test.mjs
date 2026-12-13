// tests/score-studio-draft-aliases.test.mjs - old-path Game rules drafts move to their keyed
// path, and the offline Studio reads old paths as keyed. Values are in fixtures/draft-aliases.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/draft-aliases.json' with { type: 'json' };
import apiConfig from '../tools/score-studio/contentEditor/contentApi.json' with { type: 'json' };
import { MoveOldDrafts } from '../tools/score-studio/studio/draftAliases.js';
import { OfflineContentApi } from '../tools/score-studio/contentEditor/offlineContentApi.js';
import { ResetSettingsMap } from '../tools/score-studio/contentEditor/settingsAlias.js';

const { testNames } = cases;
const sources = {
    map: cases.map,
    readCurrent: async () => cases.currentText,
};

test(testNames.rebase, async () =>
{
    const content = { [cases.oldPath]: cases.draftText };
    const bases = { [cases.oldPath]: cases.oldBaseSameValue };
    assert.equal(
        await MoveOldDrafts(
            content,
            bases,
            sources,
        ),
        1,
    );
    assert.deepEqual(content, { [cases.keyedPath]: cases.draftText });
    assert.deepEqual(bases, { [cases.keyedPath]: cases.currentText });
});

test(testNames.conflict, async () =>
{
    const content = { [cases.oldPath]: cases.draftText };
    const bases = { [cases.oldPath]: cases.oldBaseOtherValue };
    await MoveOldDrafts(
        content,
        bases,
        sources,
    );
    assert.deepEqual(bases, { [cases.keyedPath]: cases.oldBaseOtherValue });
});

test(testNames.keyedWins, async () =>
{
    const content = {
        [cases.oldPath]: cases.draftText,
        [cases.keyedPath]: cases.keyedDraftText,
    };
    assert.equal(
        await MoveOldDrafts(
            content,
            {},
            sources,
        ),
        0,
    );
    assert.equal(content[cases.keyedPath], cases.keyedDraftText);
    assert.equal(content[cases.oldPath], cases.draftText);
});

test(testNames.untouched, async () =>
{
    const content = { [cases.otherPath]: cases.draftText };
    assert.equal(
        await MoveOldDrafts(
            content,
            {},
            sources,
        ),
        0,
    );
    assert.deepEqual(Object.keys(content), [cases.otherPath]);
});

function stubFetch(files)
{
    return async (url) =>
    {
        const text = files[Object.keys(files).find((file) => String(url).endsWith(file))];
        return {
            ok: text !== undefined,
            status: cases.missingStatus,
            json: async () => JSON.parse(text),
            text: async () => text,
        };
    };
}

function memoryDrafts(stored)
{
    return {
        Has: (path) => Object.hasOwn(stored, path),
        Read: (path) => stored[path],
        Write: (path, text) =>
        {
            stored[path] = text;
        },
    };
}

test(testNames.offline, async () =>
{
    const files = {
        [cases.mapFile]: JSON.stringify(cases.map),
        [cases.keyedPath.split(cases.keySeparator)[0]]: JSON.stringify(cases.moduleFile),
    };
    const realFetch = globalThis.fetch;
    globalThis.fetch = stubFetch(files);
    ResetSettingsMap();
    const stored = {};
    try
    {
        const api = new OfflineContentApi(apiConfig, memoryDrafts(stored));
        assert.equal(
            JSON.parse(await api.ReadFile(cases.oldPath))[cases.keepField],
            cases.keepValue,
        );
        await api.SaveFile(
            cases.oldPath,
            cases.draftText,
            cases.currentText,
        );
        assert.deepEqual(Object.keys(stored), [cases.keyedPath]);
        assert.equal(stored[cases.keyedPath], cases.draftText);
        const reopened = await api.ReadFile(cases.oldPath);
        assert.deepEqual(JSON.parse(reopened), JSON.parse(cases.draftText));
    }
    finally
    {
        globalThis.fetch = realFetch;
        ResetSettingsMap();
    }
});
