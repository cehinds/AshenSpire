// A status keeps its count in `stacks`, or in its meter for build-up statuses, so the debug bridge
// and Studio's playtest code read a total through getStacks(), never from `.stacks` directly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SCANNED_DIRECTORIES = ['src/dev', 'tools/score-studio/studio/playDebug'];
// These read the saved setup's own lines ({ status, stacks }), not a live status instance.
const SAVED_LINE_FILES = ['fightSetup.js', 'bossSetup.js'];
const RAW_READ = /\.stacks\b/;

function sourceFiles(directory)
{
    return readdirSync(directory)
        .filter((name) => name.endsWith('.js') && !SAVED_LINE_FILES.includes(name))
        .map((name) => join(directory, name));
}

test('no debug or playtest code reads a status total from .stacks', () =>
{
    const offenders = SCANNED_DIRECTORIES.flatMap(sourceFiles).filter((file) =>
        RAW_READ.test(readFileSync(file, 'utf8'))
    );
    assert.deepEqual(offenders, [], 'read the total with getStacks() or StatusTotals()');
});
