// Literal ratchet for the game code: no file under src/ or engine/ may gain tunable literals.
// The roots, the scan rules and every max live in the allowlist JSON; planted faults use a temp tree.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    FindOverMax,
    LoadAllowlist,
    MaxFor,
    MeasureFiles,
    RegisterMaxes,
} from '../tools/score-studio-literal-baseline.mjs';
import split from './fixtures/split-from-plants.json' with { type: 'json' };
import { WithPlantedFiles } from './helpers/planted-files.mjs';

const ALLOWLIST_PATH = 'tests/fixtures/game-literal-allowlist.json';
const TEMP_PREFIX = 'game-literals-';
const PLANTED_FILE = 'src/planted.js';
const PLANTED_SOURCE = 'const label = \'new\';\nconst count = 7;\nconst other = \'two\';\n';
const PLANTED_COUNT = 3;
const GENERATED_FILE = 'src/generated/mirror.js';
const GENERATED_GLOB = 'src/generated/**';
const LOWERED_BY = 4;
const LOWERABLE_FILE = 'src/lowerable.js';
const LOWERABLE_MAX = 6;
const GONE_FILE = 'src/gone.js';
const GROWN_FILE = 'src/grown.js';
const GROWN_COUNT = 5;
const NEW_FILE = 'src/new.js';
const NEW_COUNT = 2;

const allowlist = LoadAllowlist(ALLOWLIST_PATH);
const measured = MeasureFiles(allowlist.scan);

function withPlantedTree(run)
{
    const root = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    try
    {
        mkdirSync(join(root, 'src'));
        writeFileSync(join(root, PLANTED_FILE), PLANTED_SOURCE);
        run(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

function plantedAllowlist(files)
{
    return {
        scan: {
            ...allowlist.scan,
            roots: ['src'],
        },
        files,
    };
}

test('no game file holds more literals than its max', () =>
{
    const over = FindOverMax(measured, allowlist);
    assert.deepEqual(over, [], 'move the new literals to JSON instead of raising a max');
});

test('a new file with literals and no entry is caught', () =>
{
    withPlantedTree((root) =>
    {
        const planted = plantedAllowlist({});
        const found = MeasureFiles(planted.scan, root);
        assert.deepEqual(FindOverMax(found, planted), [`${PLANTED_FILE}: ${PLANTED_COUNT} > 0`]);
    });
});

test('a file that gains a literal over its max is caught', () =>
{
    withPlantedTree((root) =>
    {
        const planted = plantedAllowlist({ [PLANTED_FILE]: { max: PLANTED_COUNT - 1 } });
        const found = MeasureFiles(planted.scan, root);
        assert.equal(MaxFor(PLANTED_FILE, planted), PLANTED_COUNT - 1);
        assert.equal(FindOverMax(found, planted).length, 1);
    });
});

test('a file at its max passes', () =>
{
    withPlantedTree((root) =>
    {
        const planted = plantedAllowlist({ [PLANTED_FILE]: { max: PLANTED_COUNT } });
        const found = MeasureFiles(planted.scan, root);
        assert.deepEqual(FindOverMax(found, planted), []);
    });
});

test('a file that drops below its max passes without a register run', () =>
{
    withPlantedTree((root) =>
    {
        const planted = plantedAllowlist({ [PLANTED_FILE]: { max: PLANTED_COUNT + LOWERED_BY } });
        const found = MeasureFiles(planted.scan, root);
        assert.deepEqual(FindOverMax(found, planted), []);
    });
});

function registerCase(allowRaise)
{
    const planted = plantedAllowlist({
        [LOWERABLE_FILE]: { max: LOWERABLE_MAX },
        [GONE_FILE]: { max: LOWERABLE_MAX },
        [GROWN_FILE]: { max: 1 },
    });
    const measuredNow = {
        [LOWERABLE_FILE]: { total: 1 },
        [GROWN_FILE]: { total: GROWN_COUNT },
        [NEW_FILE]: { total: NEW_COUNT },
    };
    return RegisterMaxes(planted, measuredNow, allowRaise);
}

test('register lowers maxes and drops gone files but never raises or adds', () =>
{
    const { files, refused } = registerCase(false);
    assert.deepEqual(files, {
        [LOWERABLE_FILE]: { max: 1 },
        [GROWN_FILE]: { max: 1 },
    });
    assert.equal(refused.length, 2);
});

test('register raises and adds only with the allow-raise flag', () =>
{
    const { files, refused } = registerCase(true);
    assert.deepEqual(files, {
        [LOWERABLE_FILE]: { max: 1 },
        [GROWN_FILE]: { max: GROWN_COUNT },
        [NEW_FILE]: { max: NEW_COUNT },
    });
    assert.deepEqual(refused, []);
});

test('a generated file with literals is ignored, a hand-written one beside it is not', () =>
{
    withPlantedTree((root) =>
    {
        mkdirSync(join(root, 'src', 'generated'));
        writeFileSync(join(root, GENERATED_FILE), PLANTED_SOURCE);
        const planted = plantedAllowlist({});
        planted.scan.exclude = [GENERATED_GLOB];
        const found = MeasureFiles(planted.scan, root);
        assert.equal(found[GENERATED_FILE], undefined);
        assert.deepEqual(FindOverMax(found, planted), [`${PLANTED_FILE}: ${PLANTED_COUNT} > 0`]);
    });
});

test('the real exclude list covers the generated content mirrors', () =>
{
    assert.ok(allowlist.scan.exclude.includes('src/content/generated/**'));
    const counted = Object.keys(measured).filter(path => path.startsWith('src/content/generated/'));
    assert.deepEqual(counted, []);
});

function splitAllowlist(files)
{
    return {
        scan: {
            ...allowlist.scan,
            roots: split.literalRoots,
            splitFrom: split.splitFrom,
        },
        files,
    };
}

function measureSplitTree(sources)
{
    const { scan } = splitAllowlist({});
    return WithPlantedFiles(split.tempPrefix, sources, (root) => MeasureFiles(scan, root));
}

// Each case changes the planted file and says how many files then pass their max.
const splitBefore = Object.entries(measureSplitTree(split.literals.before));
const splitMaxes = Object.fromEntries(splitBefore.map(([path, counts]) =>
{
    return [path, { max: counts.total }];
}));
for (const plantCase of split.literals.cases)
{
    test(plantCase.name, () =>
    {
        const over = FindOverMax(measureSplitTree(plantCase.files), splitAllowlist(splitMaxes));
        assert.equal(over.length, plantCase.over);
    });
}
