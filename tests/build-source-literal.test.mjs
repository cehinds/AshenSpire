// The build stamp check counts `const SOURCE = '...'` in the bundle and expects exactly one, the
// stamp's own; no other source module may declare a constant with that name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE_ROOT = fileURLToPath(new URL('../src/', import.meta.url));
const STAMP_FILE = 'buildversion.js';
const STAMP_LITERAL = /const SOURCE = '/;

function sourceFiles(directory)
{
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    {
        const path = join(directory, entry.name);
        if (entry.isDirectory())
        {
            return sourceFiles(path);
        }
        return entry.name.endsWith('.js')
            ? [path]
            : [];
    });
}

test('only the build stamp declares the SOURCE constant', () =>
{
    const offenders = sourceFiles(SOURCE_ROOT)
        .filter((path) => relative(SOURCE_ROOT, path) !== STAMP_FILE)
        .filter((path) => STAMP_LITERAL.test(readFileSync(path, 'utf8')))
        .map((path) => relative(SOURCE_ROOT, path).split(sep).join('/'));
    assert.deepEqual(offenders, []);
});
