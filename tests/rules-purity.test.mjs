// Rules purity: rules code may not read the clock, roll an unseeded random or touch storage.
// Planted hits live in a temp tree; values come from tests/fixtures/rules-purity-cases.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import cases from './fixtures/rules-purity-cases.json' with { type: 'json' };
import {
    BuildMatchers,
    CompareToBaseline,
    CountHits,
    LoadBaseline,
    LoadConfig,
    MeasureHits,
    RegisterBaseline,
} from '../tools/rules-purity.mjs';

const FILES = cases.files;
const KEYS = cases.keys;
const ONE_HIT = 1;
const EMPTY = 0;

function plantedSource(lineNames)
{
    return lineNames.map((name) => cases.lines[name]).join(cases.emptyText);
}

function plantedFiles()
{
    const planted = Object.entries(cases.planted).map(([role, lineNames]) => [
        FILES[role],
        plantedSource(lineNames),
    ]);
    return [
        ...planted,
        [
            FILES.comment,
            cases.commentSource,
        ],
    ];
}

function plantedConfig()
{
    return {
        ...LoadConfig(),
        scopes: cases.scopes,
        adapters: {
            paths: cases.adapterPaths,
        },
    };
}

function withPlantedTree(run)
{
    const root = mkdtempSync(join(tmpdir(), cases.tempPrefix));
    try
    {
        for (const [path, source] of plantedFiles())
        {
            mkdirSync(dirname(join(root, path)), { recursive: true });
            writeFileSync(join(root, path), source);
        }
        return run(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

function linesFor(grown, path)
{
    return grown.filter((line) => line.startsWith(path));
}

test(cases.name.realTree, () =>
{
    const config = LoadConfig();
    const { grown } = CompareToBaseline(
        MeasureHits(config),
        LoadBaseline(config),
        config,
    );
    assert.deepEqual(grown, []);
});

test(cases.name.ruleSites, () =>
{
    const matchers = BuildMatchers(LoadConfig());
    for (const path of cases.ruleSites)
    {
        const hits = CountHits(readFileSync(path, cases.encoding), matchers);
        assert.equal(
            hits[KEYS.random],
            undefined,
            path + cases.message.stillRandom,
        );
    }
});

test(cases.name.countsCode, () =>
{
    const matchers = BuildMatchers(LoadConfig());
    const allLines = plantedSource(Object.keys(cases.lines));
    assert.deepEqual(CountHits(allLines, matchers), {
        [KEYS.random]: ONE_HIT,
        [KEYS.clock]: ONE_HIT,
        [KEYS.storage]: ONE_HIT,
    });
    assert.deepEqual(CountHits(cases.commentSource, matchers), {});
});

test(cases.name.adapterAndComment, () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        assert.deepEqual(Object.keys(measured).sort(), [
            FILES.zero,
            FILES.baseline,
        ]);
        assert.equal(measured[FILES.baseline].counts[KEYS.clock], cases.twoHits);
    });
});

test(cases.name.zeroScope, () =>
{
    withPlantedTree((root) =>
    {
        const config = plantedConfig();
        const baseline = {
            files: {
                [FILES.zero]: {
                    [KEYS.random]: cases.highBaseline,
                },
                [FILES.baseline]: {
                    [KEYS.random]: ONE_HIT,
                    [KEYS.clock]: cases.twoHits,
                },
            },
        };
        const { grown } = CompareToBaseline(
            MeasureHits(config, root),
            baseline,
            config,
        );
        assert.equal(grown.length, ONE_HIT);
        assert.equal(linesFor(grown, FILES.zero).length, ONE_HIT);
    });
});

test(cases.name.baselineScope, () =>
{
    withPlantedTree((root) =>
    {
        const config = plantedConfig();
        const measured = MeasureHits(config, root);
        const tight = {
            files: {
                [FILES.baseline]: {
                    [KEYS.clock]: ONE_HIT,
                },
            },
        };
        const loose = {
            files: {
                [FILES.baseline]: {
                    [KEYS.random]: cases.highBaseline,
                    [KEYS.clock]: cases.highBaseline,
                },
            },
        };
        const tightGrown = CompareToBaseline(
            measured,
            tight,
            config,
        ).grown;
        const looseGrown = CompareToBaseline(
            measured,
            loose,
            config,
        ).grown;
        assert.equal(linesFor(tightGrown, FILES.baseline).length, cases.twoHits);
        assert.equal(linesFor(looseGrown, FILES.baseline).length, EMPTY);
    });
});

test(cases.name.register, () =>
{
    withPlantedTree((root) =>
    {
        const config = plantedConfig();
        const measured = MeasureHits(config, root);
        const previous = {
            files: {
                [FILES.baseline]: {
                    [KEYS.random]: cases.highBaseline,
                    [KEYS.clock]: ONE_HIT,
                },
                [FILES.comment]: {
                    [KEYS.storage]: ONE_HIT,
                },
            },
        };
        const { files, refused } = RegisterBaseline(
            previous,
            measured,
            config,
            false,
        );
        assert.deepEqual(files, {
            [FILES.baseline]: {
                [KEYS.random]: ONE_HIT,
                [KEYS.clock]: ONE_HIT,
            },
        });
        assert.equal(refused.length, ONE_HIT);
        const raised = RegisterBaseline(
            previous,
            measured,
            config,
            true,
        );
        assert.equal(raised.files[FILES.baseline][KEYS.clock], cases.twoHits);
        assert.equal(raised.files[FILES.zero], undefined);
    });
});
