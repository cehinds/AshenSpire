// Literal ratchet: no Score Studio file may hold more literals than its allowlist max.
// The files, the scan rules and every max live in the allowlist JSON.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CountLiterals,
    LoadAllowlist,
    MeasureFiles,
} from '../tools/score-studio-literal-baseline.mjs';

const ALLOWLIST_PATH = 'tests/fixtures/score-studio-literal-allowlist.json';
const REFRESH_COMMAND = 'node tools/score-studio-literal-baseline.mjs --write';
const COUNT_WIDTH = 5;

const allowlist = LoadAllowlist(ALLOWLIST_PATH);
const measured = MeasureFiles(allowlist.scan);

function countLine(path, counts)
{
    const entry = allowlist.files[path];
    const limit = entry === undefined
        ? 'no entry'
        : `max ${entry.max}`;
    return `${String(counts.total).padStart(COUNT_WIDTH)}  ${path} (${limit})`;
}

test('the scanner counts what its cases expect', () =>
{
    for (const scannerCase of allowlist.scannerCases)
    {
        const counts = CountLiterals(scannerCase.source, allowlist.scan);
        assert.deepEqual(counts, scannerCase.expected, scannerCase.$note);
    }
});

test('every scanned file has an allowlist entry', () =>
{
    const missing = Object.keys(measured).filter(path => allowlist.files[path] === undefined);
    assert.deepEqual(missing, [], `add these files with: ${REFRESH_COMMAND}`);
});

test('no file holds more literals than its max', () =>
{
    const rows = Object.entries(measured).sort((left, right) => right[1].total - left[1].total);
    console.log(rows.map(([path, counts]) => countLine(path, counts)).join('\n'));
    const over = rows
        .filter(([path, counts]) =>
        {
            const entry = allowlist.files[path];
            return entry !== undefined && counts.total > entry.max;
        })
        .map(([path, counts]) => `${path}: ${counts.total} > ${allowlist.files[path].max}`);
    assert.deepEqual(over, [], 'move the new literals to JSON instead of raising a max');
});
