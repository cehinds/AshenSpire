// tests/save-fixtures.test.mjs — each formatted save fixture rebuilds its build's exact bytes.
//   node --test tests/save-fixtures.test.mjs

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { normalizeSourceText } from './helpers/read-source.mjs';
import { SAVE_FIXTURE_KINDS, SaveFixtureEntries } from './helpers/saveFixtures.mjs';

const FIXTURES_URL = new URL('./fixtures/', import.meta.url);
const HASH_NAME = 'sha256';
const HASH_DIGEST = 'hex';
const TEXT_ENCODING = 'utf8';
const JSON_INDENT = 2;
const TRAILING_NEWLINE = '\n';
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

function bytesHash(bytes)
{
    return createHash(HASH_NAME).update(bytes, TEXT_ENCODING).digest(HASH_DIGEST);
}

function captureLabel(capture)
{
    return `${capture.kind} ${capture.version}`;
}

function formattedSave(bytes)
{
    return JSON.stringify(
        JSON.parse(bytes),
        null,
        JSON_INDENT,
    ) + TRAILING_NEWLINE;
}

const CAPTURES = Object.values(SAVE_FIXTURE_KINDS).flatMap((kind) =>
    SaveFixtureEntries(kind).map((entry) => ({ kind, ...entry }))
);

test('every captured save rebuilds the exact bytes its build wrote', () =>
{
    assert.ok(CAPTURES.length > 0, 'the corpus lists captures');
    for (const capture of CAPTURES)
    {
        const label = captureLabel(capture);
        assert.match(
            capture.sha256,
            SHA256_PATTERN,
            `${label} records the hash of its bytes`,
        );
        assert.equal(
            bytesHash(capture.bytes),
            capture.sha256,
            `${label} rebuilds its bytes`,
        );
    }
});

test('every captured save is its own formatted JSON file', () =>
{
    const files = new Set();
    for (const capture of CAPTURES)
    {
        assert.ok(!files.has(capture.file), `${captureLabel(capture)} has a file of its own`);
        files.add(capture.file);
        const fileText = readFileSync(new URL(capture.file, FIXTURES_URL), TEXT_ENCODING);
        const savedText = normalizeSourceText(fileText);
        assert.equal(
            savedText,
            formattedSave(capture.bytes),
            `${capture.file} is formatted`,
        );
    }
});
