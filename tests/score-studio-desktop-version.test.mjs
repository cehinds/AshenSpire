// tests/score-studio-desktop-version.test.mjs — version ordering for updates (no downgrade
// offered as an update) and the tar command and arguments the extraction uses.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const Updater = require('../desktop/studio/lib/updater.js');

function ReadJson(relative)
{
    return JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'));
}

const fixture = ReadJson('./fixtures/desktop-update-compare.json');
const config = ReadJson('../desktop/studio/studioDesktop.json');
const SHELL = config.shellVersion;

for (const ordering of fixture.orderings)
{
    test(`CompareVersions ${ordering.left} vs ${ordering.right}`, () =>
    {
        assert.equal(Updater.CompareVersions(ordering.left, ordering.right), ordering.expected);
    });
}

for (const status of fixture.statuses)
{
    test(`CompareManifest: ${status.name}`, () =>
    {
        const commit = status.sameCommit
            ? fixture.commits.installed
            : fixture.commits.other;
        const result = Updater.CompareManifest({
            installed: {
                commit: fixture.commits.installed,
                channel: status.installedChannel ?? 'dev',
                version: status.installedVersion,
            },
            manifest: { commit, version: status.manifestVersion, shellVersion: SHELL },
            channel: 'dev',
            shellVersion: SHELL,
            allowDowngrade: status.allowDowngrade,
        });
        assert.equal(result, status.expected);
    });
}

test('the real config does not allow downgrades by default', () =>
{
    assert.equal(config.updateCheck.allowDowngrade, false);
});

for (const tar of fixture.tarCommands)
{
    test(`TarCommandFor: ${tar.name}`, () =>
    {
        const command = Updater.TarCommandFor(config, {
            platform: tar.platform,
            env: tar.env,
            exists: () => tar.exists,
        });
        assert.equal(command, tar.expected);
    });
}

test('TarArguments gives tar a relative forward-slash archive and no drive letter', () =>
{
    const base = mkdtempSync(join(tmpdir(), 'studio-tar-'));
    const args = Updater.TarArguments(join(base, 'asset.tar.gz'), join(base, 'unpacked'));
    assert.deepEqual(args, ['-xzf', '../asset.tar.gz', '-C', '.']);
});

test('ExtractArchive unpacks a real archive with the chosen tar, and names tar errors', async () =>
{
    const base = mkdtempSync(join(tmpdir(), 'studio-tar-'));
    const source = join(base, 'src');
    mkdirSync(source);
    writeFileSync(join(source, 'a.txt'), 'hello');
    const archive = join(base, 'asset.tar.gz');
    const command = Updater.TarCommandFor(config);
    const made = spawnSync(command, ['-czf', 'asset.tar.gz', '-C', 'src', 'a.txt'], { cwd: base });
    assert.equal(made.status, 0, String(made.stderr));
    const dest = join(base, 'unpacked');
    await Updater.ExtractArchive(archive, dest, command, config.desktop.messages.tarFailed);
    assert.equal(readFileSync(join(dest, 'a.txt'), 'utf8'), 'hello');
    writeFileSync(join(base, 'bad.tar.gz'), 'not an archive');
    await assert.rejects(
        Updater.ExtractArchive(
            join(base, 'bad.tar.gz'),
            join(base, 'bad-out'),
            command,
            config.desktop.messages.tarFailed,
        ),
        /tar exited with code \d+: .+/,
    );
});
