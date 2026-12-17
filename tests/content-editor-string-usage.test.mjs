// The scan behind the Wording section's token flags: which uiStrings ids code names and the
// tokens each call passes. Fixture source and expected results live in JSON.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
    ReadStringUsage,
    ScanStringCalls,
    SummariseStringCalls,
} from '../tools/content-editor-string-usage.mjs';

const FIXTURE_URL = new URL('./fixtures/content-editor-wording.json', import.meta.url);
const FIXTURE_PATH = fileURLToPath(FIXTURE_URL);
const SOURCE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')).source;
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

test('calls are read with their tokens; spreads and variables mark the call open', () =>
{
    const sites = ScanStringCalls(SOURCE.lines.join('\n'), SOURCE.calls);
    assert.deepEqual(SummariseStringCalls(sites).ids, SOURCE.expected);
});

test('the real source tree yields usage for ids in uiStrings.csv', async () =>
{
    const usage = await ReadStringUsage(REPO_ROOT);
    assert.ok(Object.keys(usage.ids).length > 0);
});
