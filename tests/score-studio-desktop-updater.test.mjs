// tests/score-studio-desktop-updater.test.mjs — release URLs, manifest checks and update status
// (desktop/studio/lib/updater.js). Cases are tables.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const Updater = require('../desktop/studio/lib/updater.js');
const config = JSON.parse(
    readFileSync(new URL('../desktop/studio/studioDesktop.json', import.meta.url), 'utf8'),
);

const COMMIT_A = 'a'.repeat(40);
const COMMIT_B = 'b'.repeat(40);
const SHA = 'c'.repeat(64);
const SHELL_VERSION = 1;

function Manifest(overrides)
{
    return {
        schema: 1,
        channel: 'dev',
        version: '0.7.5.315',
        commit: COMMIT_A,
        shellVersion: SHELL_VERSION,
        snapshot: { asset: 'ScoreStudio-snapshot.tar.gz', sha256: SHA, bytes: 10 },
        ...overrides,
    };
}

const URL_CASES = [
    {
        channel: 'dev',
        asset: 'studio-manifest.json',
        expected:
            'https://github.com/cehinds/AshenSpire/releases/download/studio-dev/studio-manifest.json',
    },
    {
        channel: 'release',
        asset: 'ScoreStudio-Setup.exe',
        expected:
            'https://github.com/cehinds/AshenSpire/releases/download/studio-release/ScoreStudio-Setup.exe',
    },
];

for (const testCase of URL_CASES)
{
    test(`ReleaseAssetUrl ${testCase.channel} ${testCase.asset}`, () =>
    {
        assert.equal(
            Updater.ReleaseAssetUrl(config, testCase.channel, testCase.asset),
            testCase.expected,
        );
    });
}

const COMPARE_CASES = [
    {
        name: 'same commit and channel is current',
        installed: { commit: COMMIT_A, channel: 'dev' },
        manifest: Manifest(),
        expected: 'current',
    },
    {
        name: 'other commit is available',
        installed: { commit: COMMIT_B, channel: 'dev' },
        manifest: Manifest(),
        expected: 'available',
    },
    {
        name: 'same commit on another channel is available',
        installed: { commit: COMMIT_A, channel: 'test' },
        manifest: Manifest(),
        expected: 'available',
    },
    {
        name: 'nothing installed is available',
        installed: { commit: '', channel: '' },
        manifest: Manifest(),
        expected: 'available',
    },
    {
        name: 'newer shell is shell-required',
        installed: { commit: COMMIT_B, channel: 'dev' },
        manifest: Manifest({ shellVersion: SHELL_VERSION + 1 }),
        expected: 'shell-required',
    },
];

for (const testCase of COMPARE_CASES)
{
    test(`CompareManifest: ${testCase.name}`, () =>
    {
        const status = Updater.CompareManifest({
            installed: testCase.installed,
            manifest: testCase.manifest,
            channel: 'dev',
            shellVersion: SHELL_VERSION,
        });
        assert.equal(status, testCase.expected);
    });
}

const VALIDATE_CASES = [
    { name: 'a good manifest', manifest: Manifest(), valid: true },
    { name: 'a short commit', manifest: Manifest({ commit: 'abc123' }), valid: false },
    { name: 'an uppercase commit', manifest: Manifest({ commit: 'A'.repeat(40) }), valid: false },
    {
        name: 'a bad sha256',
        manifest: Manifest({ snapshot: { asset: 'x', sha256: 'zz', bytes: 1 } }),
        valid: false,
    },
    { name: 'an unknown channel', manifest: Manifest({ channel: 'nightly' }), valid: false },
    { name: 'the wrong channel', manifest: Manifest({ channel: 'test' }), valid: false },
    {
        name: 'a missing size',
        manifest: Manifest({ snapshot: { asset: 'x', sha256: SHA } }),
        valid: false,
    },
    { name: 'no object at all', manifest: null, valid: false },
];

for (const testCase of VALIDATE_CASES)
{
    test(`ValidateManifest: ${testCase.name}`, () =>
    {
        const problem = Updater.ValidateManifest(testCase.manifest, config, 'dev');
        assert.equal(problem === '', testCase.valid, problem);
    });
}

test('FetchManifest returns an error result when the request fails', async () =>
{
    const failing = async () =>
    {
        throw new Error('offline');
    };
    const result = await Updater.FetchManifest(config, 'dev', failing);
    assert.equal(result.status, 'error');
});

test('FetchManifest returns the manifest when it is valid', async () =>
{
    const serving = async () => ({ ok: true, json: async () => Manifest() });
    const result = await Updater.FetchManifest(config, 'dev', serving);
    assert.equal(result.status, 'ok');
    assert.equal(result.manifest.commit, COMMIT_A);
});

function MakeSnapshotsDir(listed)
{
    const snapshotsDir = mkdtempSync(join(tmpdir(), 'studio-snaps-'));
    const finalDir = join(snapshotsDir, COMMIT_A);
    const snapshotDir = join(finalDir, config.snapshot.folder);
    mkdirSync(snapshotDir, { recursive: true });
    writeFileSync(join(snapshotDir, 'a.json'), 'mine');
    writeFileSync(join(finalDir, config.snapshot.fileList), JSON.stringify(listed));
    return { snapshotsDir, snapshotDir };
}

function RefuseDownload()
{
    throw new Error('the installed snapshot must not be downloaded again');
}

test('PrepareSnapshot reuses the installed snapshot instead of deleting it', async () =>
{
    const { snapshotsDir, snapshotDir } = MakeSnapshotsDir({ 'a.json': 'x' });
    const result = await Updater.PrepareSnapshot({
        config,
        manifest: Manifest(),
        snapshotsDir,
        installedSnapshotDir: snapshotDir,
        fetchImpl: RefuseDownload,
    });
    assert.equal(result.status, 'ok');
    assert.equal(result.snapshotDir, snapshotDir);
    assert.equal(readFileSync(join(snapshotDir, 'a.json'), 'utf8'), 'mine');
});

test('PrepareSnapshot leaves an incomplete installed snapshot in place', async () =>
{
    const { snapshotsDir, snapshotDir } = MakeSnapshotsDir({ 'gone.json': 'x' });
    const result = await Updater.PrepareSnapshot({
        config,
        manifest: Manifest(),
        snapshotsDir,
        installedSnapshotDir: snapshotDir,
        fetchImpl: async () =>
        {
            throw new Error('offline');
        },
    });
    assert.equal(result.status, 'error');
    assert.equal(
        existsSync(join(snapshotDir, 'a.json')),
        true,
        'the installed folder is untouched',
    );
});

const STALL_TIMEOUT_MS = 100;
const STALL_LIMIT_MS = 3000;

function StalledBodyFetch()
{
    const body = new ReadableStream({
        start()
        {},
    });
    return Promise.resolve({ ok: true, status: 200, body });
}

test('DownloadAsset times out when the body stalls after the headers', async () =>
{
    const dest = join(mkdtempSync(join(tmpdir(), 'studio-dl-')), 'asset.bin');
    const started = Date.now();
    await assert.rejects(
        Updater.DownloadAsset('https://x/y', dest, STALL_TIMEOUT_MS, StalledBodyFetch),
    );
    assert.ok(Date.now() - started < STALL_LIMIT_MS, 'gave up near the timeout');
});

test('PrepareSnapshot returns an error result when the download body stalls', async () =>
{
    const snapshotsDir = mkdtempSync(join(tmpdir(), 'studio-snaps-'));
    const fast = { ...config, updateCheck: { timeoutMs: STALL_TIMEOUT_MS } };
    const started = Date.now();
    const result = await Updater.PrepareSnapshot({
        config: fast,
        manifest: Manifest(),
        snapshotsDir,
        installedSnapshotDir: '',
        fetchImpl: StalledBodyFetch,
    });
    assert.equal(result.status, 'error');
    assert.ok(Date.now() - started < STALL_LIMIT_MS, 'gave up near the timeout');
});
