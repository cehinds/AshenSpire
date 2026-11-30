// tests/score-studio-desktop-bridge.test.mjs — the desktop IPC handlers (desktop/studio/lib/bridge.js)
// over a fake session: repo-folder restarts, update failures returned as results.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { Handlers } = require('../desktop/studio/lib/bridge.js');
const config = JSON.parse(
    readFileSync(new URL('../desktop/studio/studioDesktop.json', import.meta.url), 'utf8'),
);

function MakeRepo()
{
    const repo = mkdtempSync(join(tmpdir(), 'studio-repo-'));
    config.repoMarkers.forEach((marker) => mkdirSync(join(repo, marker), { recursive: true }));
    return repo;
}

function MakeSession(overrides)
{
    const userDataDir = mkdtempSync(join(tmpdir(), 'studio-user-'));
    const session = {
        config,
        userDataDir,
        settings: {
            channel: 'dev',
            mode: 'workspace',
            repoFolder: '',
            installed: {
                version: '1',
                commit: 'a'.repeat(40),
                channel: 'dev',
                builtAt: '',
                snapshotDir: '',
            },
        },
        bundled: { snapshotDir: userDataDir },
        paths: { workspace: join(userDataDir, 'ws'), snapshots: join(userDataDir, 'snaps') },
        restarts: 0,
        restart: async () =>
        {
            session.restarts += 1;
        },
        dialog: null,
        shell: { openExternal: async () => undefined },
        ...overrides,
    };
    return session;
}

const MODE_CASES = [
    { name: 'repo mode with a new folder restarts', mode: 'repo', previous: '', restarts: 1 },
    { name: 'workspace mode does not restart', mode: 'workspace', previous: '', restarts: 0 },
    { name: 'the same folder does not restart', mode: 'repo', previous: 'same', restarts: 0 },
];

for (const testCase of MODE_CASES)
{
    test(`chooseRepoFolder: ${testCase.name}`, async () =>
    {
        const repo = MakeRepo();
        const session = MakeSession({
            dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [repo] }) },
        });
        session.settings.mode = testCase.mode;
        session.settings.repoFolder = testCase.previous === 'same' ? repo : testCase.previous;
        const result = await Handlers(session).chooseRepoFolder();
        assert.equal(result.ok, true);
        assert.equal(session.restarts, testCase.restarts);
    });
}

test('applyUpdate returns a failed result when the manifest fetch throws', async () =>
{
    const session = MakeSession();
    const original = globalThis.fetch;
    globalThis.fetch = async () =>
    {
        throw new Error('offline');
    };
    try
    {
        const result = await Handlers(session).applyUpdate('dev');
        assert.equal(result.ok, false);
        assert.match(result.message, /offline/);
    }
    finally
    {
        globalThis.fetch = original;
    }
});

test('getInfo hands over lastUpdate once, then clears it', async () =>
{
    const session = MakeSession();
    const lastUpdate = { kept: ['a.json'], version: '2', channel: 'dev' };
    session.settings.lastUpdate = lastUpdate;
    const handlers = Handlers(session);
    assert.deepEqual((await handlers.getInfo()).lastUpdate, lastUpdate);
    assert.equal((await handlers.getInfo()).lastUpdate, null);
});

test('a second workspace change while one runs is refused', async () =>
{
    let finishDialog = null;
    const repo = MakeRepo();
    const dialog = {
        showOpenDialog: () =>
            new Promise((resolve) =>
            {
                finishDialog = () => resolve({ canceled: false, filePaths: [repo] });
            }),
    };
    const session = MakeSession({ dialog });
    mkdirSync(session.paths.workspace, { recursive: true });
    const handlers = Handlers(session);
    const first = handlers.chooseRepoFolder();
    const second = await handlers.copyEditsToRepo();
    assert.equal(second.ok, false);
    assert.match(second.message, /still running/);
    finishDialog();
    assert.equal((await first).ok, true);
    const third = await handlers.copyEditsToRepo();
    assert.doesNotMatch(third.message, /still running/);
});

const MANIFEST_COMMIT = 'b'.repeat(40);
const BAD_ARCHIVE_SHA = 'c'.repeat(64);
const INSTALLER_TEXT = 'installer-bytes';

function FakeRelease(manifest)
{
    return async (url) =>
    {
        const isManifest = String(url).endsWith('studio-manifest.json');
        const encoder = new TextEncoder();
        const payload = isManifest
            ? JSON.stringify(manifest)
            : INSTALLER_TEXT;
        const headers = new Map([['content-length', String(payload.length)]]);
        const body = new ReadableStream({
            start(controller)
            {
                controller.enqueue(encoder.encode(payload));
                controller.close();
            },
        });
        return { ok: true, status: 200, body, headers, json: async () => manifest };
    };
}

function Manifest(shellVersion)
{
    return {
        channel: 'dev',
        version: '9.9.9.9',
        commit: MANIFEST_COMMIT,
        builtAt: '2026-01-01T00:00:00Z',
        shellVersion,
        snapshot: { asset: 'ScoreStudio-snapshot.tar.gz', sha256: BAD_ARCHIVE_SHA, bytes: 15 },
    };
}

async function WithFetch(fake, task)
{
    const original = globalThis.fetch;
    globalThis.fetch = fake;
    try
    {
        return await task();
    }
    finally
    {
        globalThis.fetch = original;
    }
}

test('installUpdate reports downloading, verifying and never restarts on a bad archive', async () =>
{
    const events = [];
    const session = MakeSession({ emitProgress: (event) => events.push(event) });
    const result = await WithFetch(
        FakeRelease(Manifest(config.shellVersion)),
        () => Handlers(session).installUpdate('dev'),
    );
    assert.equal(result.ok, false);
    assert.equal(session.restarts, 0);
    assert.deepEqual(
        [...new Set(events.map((event) => event.stage))],
        ['downloading', 'verifying'],
    );
    assert.ok(events.every((event) => event.kind === 'snapshot'));
});

test('installUpdate says shellRequired for a newer shell, opening no browser', async () =>
{
    const opened = [];
    const session = MakeSession({
        shell: { openExternal: async (url) => opened.push(url) },
    });
    const result = await WithFetch(
        FakeRelease(Manifest(config.shellVersion + 1)),
        () => Handlers(session).installUpdate('dev'),
    );
    assert.equal(result.shellRequired, true);
    assert.equal(result.ok, false);
    assert.deepEqual(opened, []);
});

const INSTALLER_SHA = createHash('sha256').update(INSTALLER_TEXT).digest('hex');
const INSTALLER_RECORD = {
    asset: 'ScoreStudio-Setup.exe',
    sha256: INSTALLER_SHA,
    bytes: INSTALLER_TEXT.length,
};

function ReleaseWith(installer)
{
    return FakeRelease({ ...Manifest(config.shellVersion), installer });
}

function DownloadWith(handlers, record)
{
    return WithFetch(ReleaseWith(record), () => handlers.downloadInstaller('dev'));
}

function InstallerSession(overrides = {})
{
    const opened = [];
    const session = MakeSession({
        shell: {
            openPath: async (file) =>
            {
                opened.push(file);
                return '';
            },
        },
        quit: () => session.quits.push(true),
        ...overrides,
    });
    session.quits = [];
    session.opened = opened;
    return session;
}

test('downloadInstaller verifies the installer, then runInstaller opens and quits', async () =>
{
    const events = [];
    const session = InstallerSession({ emitProgress: (event) => events.push(event) });
    const handlers = Handlers(session);
    assert.equal((await handlers.runInstaller()).ok, false);
    const downloaded = await DownloadWith(handlers, INSTALLER_RECORD);
    assert.equal(downloaded.ok, true);
    assert.equal(readFileSync(session.installerFile, 'utf8'), INSTALLER_TEXT);
    assert.ok(events.length > 0 && events.every((event) => event.kind === 'installer'));
    assert.equal(events.at(-1).receivedBytes, INSTALLER_TEXT.length);
    assert.equal((await handlers.runInstaller()).ok, true);
    assert.deepEqual(session.opened, [session.installerFile]);
    assert.equal(session.quits.length, 1);
});

const REFUSED_INSTALLERS = [
    { name: 'a release without an installer record', record: undefined, message: /does not list/ },
    {
        name: 'a wrong sha256',
        record: { ...INSTALLER_RECORD, sha256: 'f'.repeat(64) },
        message: /size or sha256/,
    },
    {
        name: 'a wrong size',
        record: { ...INSTALLER_RECORD, bytes: INSTALLER_TEXT.length + 1 },
        message: /size or sha256/,
    },
];

for (const refused of REFUSED_INSTALLERS)
{
    test(`downloadInstaller refuses ${refused.name}; nothing runs`, async () =>
    {
        const session = InstallerSession();
        const handlers = Handlers(session);
        const result = await DownloadWith(handlers, refused.record);
        assert.equal(result.ok, false);
        assert.match(result.message, refused.message);
        assert.equal(session.installerFile, '');
        assert.equal((await handlers.runInstaller()).ok, false);
        assert.deepEqual(session.opened, []);
    });
}

test('a failed second download clears the first installer so it cannot be run', async () =>
{
    const session = InstallerSession();
    const handlers = Handlers(session);
    await DownloadWith(handlers, INSTALLER_RECORD);
    assert.ok(session.installerFile);
    const bad = { ...INSTALLER_RECORD, sha256: 'f'.repeat(64) };
    await DownloadWith(handlers, bad);
    assert.equal(session.installerFile, '');
    assert.equal((await handlers.runInstaller()).ok, false);
});

test('runInstaller waits its turn behind a running workspace change', async () =>
{
    const session = InstallerSession();
    session.operationRunning = true;
    const result = await Handlers(session).runInstaller();
    assert.equal(result.ok, false);
    assert.match(result.message, /still running/);
});

test('restartStudio restarts the Studio on request', async () =>
{
    const session = MakeSession();
    await Handlers(session).restartStudio();
    assert.equal(session.restarts, 1);
});

test('reportMenuState keeps the page hidden and disabled flags for the next menu build', async () =>
{
    const session = MakeSession();
    const handlers = Handlers(session);
    await handlers.reportMenuState({ 'menu-project-export-game': { hidden: true } });
    assert.deepEqual(
        session.menuState,
        { 'menu-project-export-game': { hidden: true, disabled: false } },
    );
});
