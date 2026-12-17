// tests/readme-counts.test.mjs - the counts the README files generate from tracked files.
// Values come from tests/fixtures/readme-counts.json and the tool's config.

import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../tools/readme-counts/readmeCountsConfig.json' with { type: 'json' };
import fixture from './fixtures/readme-counts.json' with { type: 'json' };
import {
    CheckReadmeCounts,
    RenderCounter,
    ReplaceCounts,
} from '../tools/readme-counts/readmeCounts.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function assertCounters(ids)
{
    for (const id of ids)
    {
        assert.equal(
            RenderCounter(id, fixture.files),
            fixture.expected[id],
            id,
        );
    }
}

test(fixture.name.replacesMarkers, () =>
{
    const replaced = ReplaceCounts(
        fixture.staleText,
        fixture.files,
        fixture.readmePath,
    );

    assert.equal(replaced.text, fixture.freshText);
    assert.equal(replaced.total, 1);
});

test(fixture.name.trackedFiles, () =>
{
    assertCounters(fixture.fileCounters);
});

test(fixture.name.trackedFolders, () =>
{
    assertCounters(fixture.folderCounters);
});

test(fixture.name.unknownCounter, () =>
{
    assert.throws(
        () =>
        {
            ReplaceCounts(
                fixture.unknownCounterText,
                fixture.files,
                fixture.readmePath,
            );
        },
        (error) =>
        {
            return error.message.includes(fixture.readmePath)
                && error.message.includes(fixture.unknownCounterId);
        },
    );
});

test(fixture.name.checkPasses, () =>
{
    const result = CheckReadmeCounts(ROOT);

    assert.equal(
        result.ok,
        true,
        result.line,
    );
    assert.ok(result.line.startsWith(fixture.checkPasses));
});
