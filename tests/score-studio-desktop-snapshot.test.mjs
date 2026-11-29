// tests/score-studio-desktop-snapshot.test.mjs — snapshot file selection, hashing, manifest.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    AddImportClosure,
    BuildManifest,
    HashFiles,
    SelectSnapshotFiles,
    Sha256Hex,
} from '../desktop/studio/snapshotFiles.mjs';

const CONFIG = {
    roots: ['src', 'tools'],
    rootFiles: ['package.json', 'index.html'],
    exclude: ['tools/owner/'],
};

const SELECTION_CASES = [
    {
        name: 'keeps files under a root',
        paths: ['src/a.js', 'tools/x/y.mjs'],
        expected: ['src/a.js', 'tools/x/y.mjs'],
    },
    {
        name: 'keeps listed root files',
        paths: ['package.json', 'index.html'],
        expected: ['package.json', 'index.html'],
    },
    {
        name: 'drops excluded prefixes',
        paths: ['tools/owner/secret.mjs', 'tools/keep.mjs'],
        expected: ['tools/keep.mjs'],
    },
    {
        name: 'drops other top-level dirs',
        paths: ['tests/a.mjs', 'docs/b.md', 'desktop/studio/c.json'],
        expected: [],
    },
    {
        name: 'does not match a root as a bare prefix',
        paths: ['srcfoo/x', 'src'],
        expected: [],
    },
    {
        name: 'drops unlisted root files',
        paths: ['README.md'],
        expected: [],
    },
];

const MANIFEST_INPUT = {
    channel: 'dev',
    version: '0.7.5.315',
    commit: 'a'.repeat(40),
    builtAt: '2026-11-29T12:00:00.000Z',
    shellVersion: 1,
    asset: 'ScoreStudio-snapshot.tar.gz',
    sha256: 'b'.repeat(64),
    bytes: 123,
};

const HASH_CASES = [
    { path: 'b.txt', text: 'two' },
    { path: 'sub/a.txt', text: 'one' },
];

test('SelectSnapshotFiles applies roots, rootFiles and excludes', () =>
{
    for (const sample of SELECTION_CASES)
    {
        assert.deepEqual(SelectSnapshotFiles(sample.paths, CONFIG), sample.expected, sample.name);
    }
});

test('BuildManifest has the README schema', () =>
{
    assert.deepEqual(BuildManifest(MANIFEST_INPUT), {
        schema: 1,
        channel: 'dev',
        version: '0.7.5.315',
        commit: MANIFEST_INPUT.commit,
        builtAt: MANIFEST_INPUT.builtAt,
        shellVersion: 1,
        snapshot: {
            asset: MANIFEST_INPUT.asset,
            sha256: MANIFEST_INPUT.sha256,
            bytes: 123,
        },
    });
});

test('HashFiles maps sorted paths to sha256 of the bytes', () =>
{
    const root = mkdtempSync(join(tmpdir(), 'snapshot-hash-'));
    try
    {
        for (const sample of HASH_CASES)
        {
            mkdirSync(dirname(join(root, sample.path)), { recursive: true });
            writeFileSync(join(root, sample.path), sample.text);
        }
        const paths = HASH_CASES.map((sample) => sample.path);
        const hashes = HashFiles(root, paths);
        assert.deepEqual(Object.keys(hashes), ['b.txt', 'sub/a.txt']);
        for (const sample of HASH_CASES)
        {
            assert.equal(hashes[sample.path], Sha256Hex(Buffer.from(sample.text)));
        }
    }
    finally
    {
        rmSync(root, { recursive: true, force: true });
    }
});

test('the snapshot holds every module its own files import', () =>
{
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const studioConfig = JSON.parse(
        readFileSync(join(repoRoot, 'desktop/studio/studioDesktop.json'), 'utf8'),
    );
    const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8' })
        .split('\0')
        .filter(Boolean);
    const selected = SelectSnapshotFiles(tracked, studioConfig.snapshot);
    const files = AddImportClosure(
        repoRoot,
        selected,
        tracked,
        studioConfig.snapshot.importScanExtensions,
    );
    for (const studioImport of ['tests/helpers/test-registry.mjs', 'tests/checkers/suiteRules.mjs'])
    {
        assert.ok(files.includes(studioImport), `snapshot misses ${studioImport}`);
    }
    const again = AddImportClosure(
        repoRoot,
        files,
        tracked,
        studioConfig.snapshot.importScanExtensions,
    );
    assert.deepEqual(again, files);
});
