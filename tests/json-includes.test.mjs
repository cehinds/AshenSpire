// A JSON config can keep a long section or list in its own file and name it with `$include`.
// The plants live in tests/fixtures/json-includes/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    ResolveIncludes,
    ResolveIncludesAsync,
} from '../tools/score-studio/contentEditor/jsonIncludes.js';

const FIXTURES_FOLDER = fileURLToPath(new URL('./fixtures/json-includes/', import.meta.url));
const MAIN_FILE = 'main.json';
const TEXT_ENCODING = 'utf8';

function readFixture(path)
{
    return JSON.parse(readFileSync(join(FIXTURES_FOLDER, path), TEXT_ENCODING));
}

const MAIN = readFixture(MAIN_FILE);

test('an included list is spliced in and an included section keeps its own keys', async () =>
{
    assert.deepEqual(ResolveIncludes(MAIN.value, readFixture), MAIN.expected);
    const fetched = await ResolveIncludesAsync(MAIN.value, async (path) => readFixture(path));
    assert.deepEqual(fetched, MAIN.expected);
});

test('a file that includes itself, or a list given keys of its own, is refused', () =>
{
    assert.throws(() => ResolveIncludes(MAIN.loop, readFixture), /includes itself/);
    assert.throws(() => ResolveIncludes(MAIN.listWithKeys, readFixture), /cannot take keys/);
});
