// tests/mechanics-readme-counts.test.mjs — the generated counts block in the mechanics README.
// Values come from tests/fixtures/mechanics-readme-counts.json and the tool's config.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../tools/mechanics/readmeCountsConfig.json' with { type: 'json' };
import fixture from './fixtures/mechanics-readme-counts.json' with { type: 'json' };
import {
    CheckReadme,
    CountByPortability,
    RenderCountsSentence,
    ReplaceCountsBlock,
} from '../tools/mechanics/readmeCounts.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function readJson(relativePath)
{
    return JSON.parse(readFileSync(resolve(ROOT, relativePath), config.encoding));
}

function wrapInMarkers(body, lineBreak)
{
    const [before, after] = fixture.outside;
    return [
        before,
        config.startMarker,
        body,
        config.endMarker,
        after,
    ].join(lineBreak);
}

function makeStaleRepo()
{
    const root = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    const readmePath = resolve(root, config.readmePath);
    mkdirSync(dirname(readmePath), { recursive: true });
    copyFileSync(resolve(ROOT, config.indexPath), resolve(root, config.indexPath));
    writeFileSync(
        readmePath,
        wrapInMarkers(fixture.staleBody, config.lineBreak),
        config.encoding,
    );
    return root;
}

function sumOf(counts)
{
    return Object.values(counts).reduce((total, count) =>
    {
        return total + count;
    }, 0);
}

test(fixture.name.countsEveryMechanic, () =>
{
    const index = readJson(config.indexPath);
    const counts = CountByPortability(index);

    assert.equal(sumOf(counts), index.mechanics.length);
    assert.deepEqual(Object.keys(counts), config.portabilityOrder);
});

test(fixture.name.unknownPortability, () =>
{
    const index = {
        mechanics: [
            {
                portability: fixture.unknownPortability,
            },
        ],
    };

    assert.throws(() =>
    {
        CountByPortability(index);
    });
});

test(fixture.name.sentenceOrder, () =>
{
    const counts = Object.fromEntries(config.portabilityOrder.map((portability, position) =>
    {
        return [portability, position + 1];
    }));
    const sentence = RenderCountsSentence(counts);
    const positions = fixture.orderedParts.map((part) =>
    {
        return sentence.indexOf(part);
    });

    assert.ok(sentence.includes(fixture.sentenceTotal));
    assert.ok(!positions.includes(-1));
    assert.deepEqual(
        positions,
        [...positions].sort((left, right) =>
        {
            return left - right;
        }),
    );
});

test(fixture.name.replacesBlock, () =>
{
    for (const lineBreak of [config.lineBreak, config.windowsLineBreak])
    {
        const replaced = ReplaceCountsBlock(
            wrapInMarkers(fixture.staleBody, lineBreak),
            fixture.freshBody,
        );

        assert.equal(replaced, wrapInMarkers(fixture.freshBody, lineBreak));
    }
});

test(fixture.name.missingMarkers, () =>
{
    assert.throws(() =>
    {
        ReplaceCountsBlock(fixture.staleBody, fixture.freshBody);
    });
});

test(fixture.name.checkPasses, () =>
{
    const output = execFileSync(
        process.execPath,
        [
            resolve(ROOT, config.cliPath),
            config.checkFlag,
        ],
        {
            cwd: ROOT,
            encoding: config.encoding,
        },
    );

    assert.ok(output.includes(fixture.checkPasses));
});

test(fixture.name.checkDrift, () =>
{
    const root = makeStaleRepo();
    try
    {
        const result = CheckReadme(root);
        const readme = readFileSync(resolve(root, config.readmePath), config.encoding);

        assert.equal(result.ok, false);
        assert.equal(readme, wrapInMarkers(fixture.staleBody, config.lineBreak));
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
});
