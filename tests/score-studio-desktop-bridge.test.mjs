// tests/score-studio-desktop-bridge.test.mjs — the desktop IPC handlers (desktop/studio/lib/bridge.js)
// over a fake session: repo-folder restarts, update failures returned as results.

import test from 'node:test';
import assert from 'node:assert/strict';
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
