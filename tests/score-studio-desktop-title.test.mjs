// tests/score-studio-desktop-title.test.mjs — the window title format and where its version
// comes from (desktop/studio/lib/windowTitle.js, studioDesktop.json desktop.window).

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { WindowTitle, InstalledVersion } = require('../desktop/studio/lib/windowTitle.js');
const { Fill } = require('../desktop/studio/lib/template.js');
const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/desktop-title.json', import.meta.url), 'utf8'),
);
const realConfig = JSON.parse(
    readFileSync(new URL('../desktop/studio/studioDesktop.json', import.meta.url), 'utf8'),
);

for (const entry of fixture.titles)
{
    test(`title: ${entry.name}`, () =>
    {
        assert.equal(WindowTitle(fixture.config, entry.settings), entry.title);
    });
}

test('the title shows the game version a snapshot manifest carries', () =>
{
    const manifestVersion = fixture.buildOrdinal.release + '.' + fixture.buildOrdinal.ordinal;
    const settings = { installed: { version: manifestVersion } };
    assert.equal(InstalledVersion(settings), '0.7.5.393');
    assert.match(WindowTitle(realConfig, settings), /\(v0\.7\.5\.393\)$/);
});

test('Fill keeps a token it has no value for', () =>
{
    assert.equal(Fill('a {x} {y}', { x: 1 }), 'a 1 {y}');
});

test('the real config carries both title formats', () =>
{
    assert.ok(realConfig.desktop.window.titleFormat.includes('{version}'));
    assert.ok(realConfig.desktop.window.titleFormatUnversioned.length > 0);
});
