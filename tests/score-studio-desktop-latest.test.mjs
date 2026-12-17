// tests/score-studio-desktop-latest.test.mjs — the update modal reads the version that the
// real checkForUpdate handler returns, so "Version 0.7.5.400 is available on dev." shows it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import {
    EventType,
    InitialUpdateState,
    ReduceUpdate,
    UpdateView,
} from '../tools/score-studio/desktopUpdateModel.js';

const require = createRequire(import.meta.url);
const { Handlers } = require('../desktop/studio/lib/bridge.js');
const config = JSON.parse(
    readFileSync(new URL('../desktop/studio/studioDesktop.json', import.meta.url), 'utf8'),
);
const AVAILABLE_VERSION = '0.7.5.400';
const MANIFEST = {
    channel: 'dev',
    version: AVAILABLE_VERSION,
    commit: 'd'.repeat(40),
    builtAt: '2026-01-01T00:00:00Z',
    shellVersion: config.shellVersion,
    snapshot: { asset: 'ScoreStudio-snapshot.tar.gz', sha256: 'e'.repeat(64), bytes: 10 },
};

async function RealCheckResult()
{
    const session = {
        config,
        settings: {
            channel: 'dev',
            installed: { version: '0.7.5.393', commit: 'a'.repeat(40), channel: 'dev' },
        },
    };
    const original = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => MANIFEST });
    try
    {
        return await Handlers(session).checkForUpdate('dev');
    }
    finally
    {
        globalThis.fetch = original;
    }
}

test('the real checkForUpdate result names the available version in the offer', async () =>
{
    const result = await RealCheckResult();
    assert.equal(result.status, 'available');
    let state = ReduceUpdate(InitialUpdateState(), { type: EventType.checked, result });
    const view = UpdateView(state, { version: '0.7.5.393', channel: 'dev' });
    assert.ok(view.lines.includes(`Version ${AVAILABLE_VERSION} is available on dev.`));
});

test('a bare version field or string is read as the available version too', () =>
{
    const info = { version: '1', channel: 'dev' };
    for (const result of [
        { status: 'available', version: AVAILABLE_VERSION },
        { status: 'available', latest: AVAILABLE_VERSION },
        { status: 'available', latestVersion: AVAILABLE_VERSION },
    ])
    {
        const state = ReduceUpdate(InitialUpdateState(), { type: EventType.checked, result });
        const view = UpdateView(state, info);
        assert.ok(view.lines.includes(`Version ${AVAILABLE_VERSION} is available on dev.`));
    }
});
