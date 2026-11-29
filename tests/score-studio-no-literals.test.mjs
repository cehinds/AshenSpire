// Literal ratchet: no Score Studio file may hold more literals than its allowlist max.
// The files, the scan rules and every max live in the allowlist JSON.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CountLiterals,
    FormatCount,
    LoadAllowlist,
    MeasureFiles,
} from '../tools/score-studio-literal-baseline.mjs';

const REFRESH_COMMAND = 'node tools/score-studio-literal-baseline.mjs --write';
const NEWLINE = '\n';

const allowlist = LoadAllowlist();
const measured = MeasureFiles(allowlist.scan);

function countLine(path, counts)
{
    const entry = allowlist.files[path];
    const limit = entry === undefined
        ? 'no entry'
        : `max ${entry.max}`;
    return `${FormatCount(counts.total)}  ${path} (${limit})`;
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

function entryMismatches(compare, describe)
{
    return Object.entries(measured)
        .filter(([path, counts]) =>
        {
            const entry = allowlist.files[path];
            return entry !== undefined && compare(counts.total, entry.max);
        })
        .map(([path, counts]) => describe(path, counts.total, allowlist.files[path].max));
}

test('no file holds more literals than its max', () =>
{
    const rows = Object.entries(measured).sort((left, right) => right[1].total - left[1].total);
    console.log(rows.map(([path, counts]) => countLine(path, counts)).join(NEWLINE));
    const over = entryMismatches(
        (total, max) => total > max,
        (path, total, max) => `${path}: ${total} > ${max}`,
    );
    assert.deepEqual(over, [], 'move the new literals to JSON instead of raising a max');
});

test('no max sits above its file count', () =>
{
    const under = entryMismatches(
        (total, max) => total < max,
        (path, total, max) => `${path}: ${total} < ${max}`,
    );
    assert.deepEqual(under, [], `lower these maxes to the count, or run: ${REFRESH_COMMAND}`);
});

test('every allowlist entry names a scanned file', () =>
{
    const stale = Object.keys(allowlist.files).filter(path => measured[path] === undefined);
    assert.deepEqual(stale, [], `remove these entries, or run: ${REFRESH_COMMAND}`);
});
