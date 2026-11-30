// tests/score-studio-desktop-web.test.mjs — the browser build's version and update check
// (tools/score-studio/studioVersion.js), the window title with a project, and that the web and
// desktop version comparisons agree.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import {
    CompareVersions,
    CreateWebUpdateAdapter,
    ReadPublishedVersion,
} from '../tools/score-studio/studioVersion.js';
import {
    EventType,
    InitialUpdateState,
    ReduceUpdate,
    UpdateView,
} from '../tools/score-studio/desktopUpdateModel.js';

const require = createRequire(import.meta.url);
const Updater = require('../desktop/studio/lib/updater.js');
const { WindowTitle } = require('../desktop/studio/lib/windowTitle.js');

function ReadJson(relative)
{
    return JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'));
}

const compare = ReadJson('./fixtures/desktop-update-compare.json');
const uiConfig = ReadJson('../tools/score-studio/desktopUi.json');
const desktopConfig = ReadJson('../desktop/studio/studioDesktop.json');
const pagesStudio = ReadJson('../tools/pages-studio.json');
const BASE = 'http://localhost/';

function FakeFetch(record)
{
    return async () => ({ ok: record !== null, json: async () => record });
}

test('the page and the desktop shell order versions the same way', () =>
{
    compare.orderings.forEach((ordering) =>
    {
        assert.equal(
            CompareVersions(ordering.left, ordering.right),
            Updater.CompareVersions(ordering.left, ordering.right),
            `${ordering.left} vs ${ordering.right}`,
        );
    });
});

test('the published version is release.ordinal from buildordinal.json', async () =>
{
    const version = await ReadPublishedVersion(
        FakeFetch({ release: '0.7.5', ordinal: 400 }),
        BASE,
    );
    assert.equal(version, '0.7.5.400');
    assert.equal(await ReadPublishedVersion(FakeFetch(null), BASE), '');
});

const WEB_CASES = [
    { name: 'a newer published build', published: 400, status: 'reload-available' },
    { name: 'the same build', published: 393, status: 'current' },
    { name: 'an older published build', published: 391, status: 'current' },
];

for (const webCase of WEB_CASES)
{
    test(`web check: ${webCase.name}`, async () =>
    {
        const adapter = CreateWebUpdateAdapter({
            pageVersion: '0.7.5.393',
            fetchImpl: FakeFetch({ release: '0.7.5', ordinal: webCase.published }),
            location: { pathname: '/dev/score-studio/tools/score-studio/' },
            base: BASE,
        });
        const result = await adapter.checkForUpdate();
        assert.equal(result.status, webCase.status);
        const info = await adapter.getInfo();
        assert.deepEqual(info, { version: '0.7.5.393', channel: 'dev' });
    });
}

test('a newer web build offers Reload and no install', async () =>
{
    const adapter = CreateWebUpdateAdapter({
        pageVersion: '0.7.5.393',
        fetchImpl: FakeFetch({ release: '0.7.5', ordinal: 400 }),
        location: { pathname: '/dev/score-studio/' },
        base: BASE,
    });
    const result = await adapter.checkForUpdate();
    const state = ReduceUpdate(InitialUpdateState(), { type: EventType.checked, result });
    const view = UpdateView(state, await adapter.getInfo());
    assert.deepEqual(view.actions, ['cancel', 'reload']);
    assert.ok(view.lines.includes('Version 0.7.5.400 is available. Reload to get it.'));
});

test('an unreadable published file is an error, not an update', async () =>
{
    const adapter = CreateWebUpdateAdapter({
        pageVersion: '0.7.5.393',
        fetchImpl: FakeFetch(null),
        location: { pathname: '/' },
        base: BASE,
    });
    assert.equal((await adapter.checkForUpdate()).status, 'error');
    assert.equal((await adapter.getInfo()).channel, '');
});

test('the web channel pattern covers every channel the Pages site publishes', () =>
{
    const pattern = new RegExp(uiConfig.web.channelPattern);
    pagesStudio.channels.forEach((channel) =>
    {
        assert.equal(pattern.exec(`/${channel}/score-studio/`)?.[1], channel);
    });
});

test('the window title carries the project name and unsaved mark when a project is open', () =>
{
    const settings = { installed: { version: '0.7.5.393' } };
    assert.equal(
        WindowTitle(desktopConfig, settings, 'Project: Mine *'),
        'AshenSpire - Score Studio (v0.7.5.393) - Project: Mine *',
    );
    const plain = WindowTitle(desktopConfig, settings, '');
    assert.equal(plain, 'AshenSpire - Score Studio (v0.7.5.393)');
    assert.equal(WindowTitle(desktopConfig, { installed: {} }, 'X'), 'AshenSpire - Score Studio');
});
