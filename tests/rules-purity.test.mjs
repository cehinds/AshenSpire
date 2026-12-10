// Rules purity: rules code may not read the clock, roll an unseeded random or touch storage.
// Planted hits live in a temp tree; the real tree is checked against its baseline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
    CompareToBaseline,
    CountHits,
    BuildMatchers,
    LoadBaseline,
    LoadConfig,
    MeasureHits,
    RegisterBaseline,
} from '../tools/rules-purity.mjs';

const TEMP_PREFIX = 'rules-purity-';
const ZERO_FILE = 'core/rules.js';
const BASELINE_FILE = 'legacy/rules.js';
const ADAPTER_FILE = 'core/host/clock.js';
const COMMENT_FILE = 'legacy/notes.js';
const RANDOM_LINE = 'const roll = Math.random();\n';
const CLOCK_LINE = 'const now = Date.now();\n';
const STORAGE_LINE = 'localStorage.setItem(key, value);\n';
const COMMENT_SOURCE = [
    '// Headless: no localStorage, no Date.now().',
    '/* Math.random is banned here. */',
    "export const url = 'https://example.test//path';",
    '',
].join('\n');
const PLANTED = {
    [ZERO_FILE]: RANDOM_LINE,
    [BASELINE_FILE]: `${RANDOM_LINE}${CLOCK_LINE}${CLOCK_LINE}`,
    [ADAPTER_FILE]: `${CLOCK_LINE}${STORAGE_LINE}`,
    [COMMENT_FILE]: COMMENT_SOURCE,
};
const RULE_PATH_SITES = [
    'src/engine/attributeTriggers.js',
    'src/model/rewardRules.js',
    'src/model/state.js',
];
const RANDOM_KEY = 'mathRandom';
const CLOCK_KEY = 'dateNow';
const STORAGE_KEY = 'localStorage';
const TWO_HITS = 2;
const HIGH_BASELINE = 9;

function plantedConfig()
{
    const real = LoadConfig();
    return {
        ...real,
        scopes: [
            {
                id: 'core',
                roots: ['core'],
                start: real.starts.zero,
            },
            {
                id: 'legacy',
                roots: ['legacy'],
                start: real.starts.baseline,
            },
        ],
        adapters: {
            paths: ['core/host/**'],
        },
    };
}

function withPlantedTree(run)
{
    const root = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    try
    {
        for (const [path, source] of Object.entries(PLANTED))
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

test("today's tree has no hit beyond its baseline, and engine/ has none at all", () =>
{
    const config = LoadConfig();
    const { grown } = CompareToBaseline(
        MeasureHits(config),
        LoadBaseline(config),
        config,
    );
    assert.deepEqual(grown, []);
});

test('the three rule-path random sites roll on the seeded rng', () =>
{
    const matchers = BuildMatchers(LoadConfig());
    for (const path of RULE_PATH_SITES)
    {
        const hits = CountHits(readFileSync(path, 'utf8'), matchers);
        assert.equal(
            hits[RANDOM_KEY],
            undefined,
            `${path} still calls Math.random`,
        );
    }
});

test('each forbidden name is counted in code, never in a comment', () =>
{
    const matchers = BuildMatchers(LoadConfig());
    assert.deepEqual(CountHits(`${RANDOM_LINE}${CLOCK_LINE}${STORAGE_LINE}`, matchers), {
        [RANDOM_KEY]: 1,
        [CLOCK_KEY]: 1,
        [STORAGE_KEY]: 1,
    });
    assert.deepEqual(CountHits(COMMENT_SOURCE, matchers), {});
});

test('an adapter is not scanned and a comment-only file has no hit', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        assert.deepEqual(Object.keys(measured).sort(), [
            ZERO_FILE,
            BASELINE_FILE,
        ]);
        assert.equal(measured[BASELINE_FILE].counts[CLOCK_KEY], TWO_HITS);
    });
});

test('a zero scope fails even when the baseline lists the file', () =>
{
    withPlantedTree((root) =>
    {
        const config = plantedConfig();
        const baseline = {
            files: {
                [ZERO_FILE]: {
                    [RANDOM_KEY]: HIGH_BASELINE,
                },
                [BASELINE_FILE]: {
                    [RANDOM_KEY]: 1,
                    [CLOCK_KEY]: TWO_HITS,
                },
            },
        };
        const { grown } = CompareToBaseline(
            MeasureHits(config, root),
            baseline,
            config,
        );
        assert.equal(grown.length, 1);
        assert.match(grown[0], new RegExp(ZERO_FILE));
    });
});

test('a baseline scope fails on growth and passes when hits drop', () =>
{
    withPlantedTree((root) =>
    {
        const config = plantedConfig();
        const measured = MeasureHits(config, root);
        const tight = {
            files: {
                [BASELINE_FILE]: {
                    [CLOCK_KEY]: 1,
                },
            },
        };
        const loose = {
            files: {
                [BASELINE_FILE]: {
                    [RANDOM_KEY]: HIGH_BASELINE,
                    [CLOCK_KEY]: HIGH_BASELINE,
                },
            },
        };
        const tightLines = CompareToBaseline(
            measured,
            tight,
            config,
        ).grown
            .filter((line) => line.startsWith(BASELINE_FILE));
        const looseLines = CompareToBaseline(
            measured,
            loose,
            config,
        ).grown
            .filter((line) => line.startsWith(BASELINE_FILE));
        assert.equal(tightLines.length, TWO_HITS);
        assert.deepEqual(looseLines, []);
    });
});

test('register lowers, refuses a raise, drops a clean file and never records a zero scope', () =>
{
    withPlantedTree((root) =>
    {
        const config = plantedConfig();
        const measured = MeasureHits(config, root);
        const previous = {
            files: {
                [BASELINE_FILE]: {
                    [RANDOM_KEY]: HIGH_BASELINE,
                    [CLOCK_KEY]: 1,
                },
                [COMMENT_FILE]: {
                    [STORAGE_KEY]: 1,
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
            [BASELINE_FILE]: {
                [RANDOM_KEY]: 1,
                [CLOCK_KEY]: 1,
            },
        });
        assert.equal(refused.length, 1);
        const raised = RegisterBaseline(
            previous,
            measured,
            config,
            true,
        );
        assert.equal(raised.files[BASELINE_FILE][CLOCK_KEY], TWO_HITS);
        assert.equal(raised.files[ZERO_FILE], undefined);
    });
});
