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
} from '../tools/score-studio-literal-baseline.mjs';

const ALLOWLIST_PATH = 'tests/fixtures/game-literal-allowlist.json';
const REFRESH_COMMAND = 'npm run literals:register-game';
const TEMP_PREFIX = 'game-literals-';
const PLANTED_FILE = 'src/planted.js';
const PLANTED_SOURCE = 'const label = \'new\';\nconst count = 7;\nconst other = \'two\';\n';
const PLANTED_COUNT = 3;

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

test('no max sits above its file count', () =>
{
    const under = Object.entries(allowlist.files)
        .filter(([path, entry]) => measured[path] !== undefined && measured[path].total < entry.max)
        .map(([path, entry]) => `${path}: ${measured[path].total} < ${entry.max}`);
    assert.deepEqual(under, [], `lower these maxes, or run: ${REFRESH_COMMAND}`);
});

test('every allowlist entry names a scanned file above the unlisted max', () =>
{
    const stale = Object.entries(allowlist.files)
        .filter(([path, entry]) => measured[path] === undefined
            || entry.max <= allowlist.scan.unlistedMax)
        .map(([path]) => path);
    assert.deepEqual(stale, [], `remove these entries, or run: ${REFRESH_COMMAND}`);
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
