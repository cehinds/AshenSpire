// tests/score-studio-desktop-settings.test.mjs — the desktop settings store (lib/settings.js):
// defaults, round trip, and a default channel that has a published build.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const Settings = require('../desktop/studio/lib/settings.js');
const config = JSON.parse(
    readFileSync(new URL('../desktop/studio/studioDesktop.json', import.meta.url), 'utf8'),
);
const pagesStudio = JSON.parse(
    readFileSync(new URL('../tools/pages-studio.json', import.meta.url), 'utf8'),
);

test('the default channel is one the release pipeline publishes', () =>
{
    assert.ok(pagesStudio.installer.channels.includes(config.defaultChannel));
    assert.ok(config.channels.some((channel) => channel.id === config.defaultChannel));
    assert.equal(Settings.DefaultSettings(config).channel, config.defaultChannel);
});

test('settings written then read come back, and unknown stored keys are kept', () =>
{
    const dir = mkdtempSync(join(tmpdir(), 'studio-settings-'));
    const settings = { ...Settings.DefaultSettings(config), channel: 'test', repoFolder: 'X' };
    Settings.WriteSettings(dir, config, settings);
    const read = Settings.ReadSettings(dir, config);
    assert.equal(read.channel, 'test');
    assert.equal(read.repoFolder, 'X');
    assert.equal(read.mode, config.desktop.modes[0]);
});

test('a missing settings file gives the defaults', () =>
{
    const dir = mkdtempSync(join(tmpdir(), 'studio-settings-'));
    assert.deepEqual(Settings.ReadSettings(dir, config), Settings.DefaultSettings(config));
});
