// tests/score-studio-source-keyed-resave.test.mjs - the Code pane saves compact JSON on a keyed
// path twice: the second save is checked against the canonical text the first one left on disk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import cases from './fixtures/source-keyed-resave.json' with { type: 'json' };
import { CopyRepoPath } from './helpers/keyed-repo.mjs';
import { ParseKeyedPath } from '../tools/score-studio/contentEditor/keyedPath.js';
import { ReadContentFile, SaveContentFile } from '../tools/content-editor-files.mjs';

const ROOT = join(import.meta.dirname, cases.repoRootFromTests);

function serverResponse(status, payload)
{
    return {
        ok: status === cases.okStatus,
        status,
        text: async () => payload.text,
        json: async () => payload,
    };
}

function installServer(temp)
{
    globalThis.fetch = async (url, options) =>
    {
        if (String(url) !== cases.saveRoute)
        {
            return serverResponse(cases.okStatus, {
                text: readFileSync(
                    join(temp, ParseKeyedPath(cases.keyedPath).file),
                    cases.encoding,
                ),
            });
        }
        const body = JSON.parse(options.body);
        try
        {
            const saved = await SaveContentFile(
                temp,
                body.path,
                body.text,
                body.baseHash,
            );
            return serverResponse(cases.okStatus, saved);
        }
        catch (error)
        {
            return serverResponse(cases.errorStatus, {
                error: error.message,
                stale: true,
            });
        }
    };
}

test(cases.testNames.twice, async () =>
{
    const temp = mkdtempSync(join(tmpdir(), cases.tempPrefix));
    try
    {
        CopyRepoPath(
            ROOT,
            temp,
            cases.keyedPath,
        );
        installServer(temp);
        const sources = await import('../tools/score-studio/studio/workspace/nav/sourceFiles.js');
        await sources.LoadSourceText(cases.keyedPath);
        for (const compact of cases.compactTexts)
        {
            const result = await sources.SaveSourceText(cases.keyedPath, compact);
            assert.equal(result.problem, cases.noProblem);
        }
        assert.ok(await ReadContentFile(temp, cases.keyedPath));
    }
    finally
    {
        rmSync(temp, { recursive: true, force: true });
    }
});
