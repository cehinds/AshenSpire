// tests/mechanics-readme-counts.test.mjs — the generated counts block in the mechanics README.
// Values come from tests/fixtures/mechanics-readme-counts.json and the tool's config.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../tools/mechanics/readmeCountsConfig.json' with { type: 'json' };
import fixture from './fixtures/mechanics-readme-counts.json' with { type: 'json' };
import {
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

function sumOf(counts)
{
    return Object.values(counts).reduce((total, count) =>
    {
        return total + count;
    }, 0);
}

test('counts every mechanic once, by portability', () =>
{
    const index = readJson(config.indexPath);
    const counts = CountByPortability(index);

    assert.equal(sumOf(counts), index.mechanics.length);
    assert.deepEqual(Object.keys(counts), config.portabilityOrder);
});

test('an unknown portability is an error, not a silent drop', () =>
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

test('the sentence names the total and each portability in order', () =>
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

test('only the text between the markers is replaced, keeping the line break', () =>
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

test('a README without markers is an error', () =>
{
    assert.throws(() =>
    {
        ReplaceCountsBlock(fixture.staleBody, fixture.freshBody);
    });
});

test('--check passes on the committed README', () =>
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
