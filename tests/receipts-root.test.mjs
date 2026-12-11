// `tools/receipts.mjs --root <dir>` reads CHANGELOG.md and changelog.d/ from <dir>, not
// from the tool's own checkout, so a caller can check a pull request tree with dev's copy.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FillText } from '../tools/changelog-fragments.mjs';
import fixture from './fixtures/receipts-root.json' with { type: 'json' };

const FILES = fixture.files;
const EXIT = fixture.exit;
const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const TOOLS = join(TESTS_DIR, ...fixture.tools.fromTests);
const TOOL = join(TOOLS, fixture.tools.receipts);
const VERDICT = join(TOOLS, fixture.tools.verdict);
const OWN_PULL = fixture.ownPull;
const LINK = FillText(fixture.link, {
    pull: OWN_PULL,
    url: fixture.url,
});

function tree({ changelogReceipt = null, fragment = null } = {})
{
    const dir = mkdtempSync(join(tmpdir(), FILES.scratchPrefix));
    const receipt = changelogReceipt ?? FillText(fixture.otherReceipt, { url: fixture.url });
    writeFileSync(join(dir, FILES.changelog), FillText(fixture.changelog, { receipt }));
    writeFileSync(join(dir, FILES.box), JSON.stringify(fixture.box));
    if (fragment !== null)
    {
        mkdirSync(join(dir, FILES.fragmentDir));
        const file = FillText(FILES.fragmentFile, { pull: OWN_PULL });
        writeFileSync(join(dir, FILES.fragmentDir, file), fragment);
    }
    return dir;
}

function checkArgs(dir, pull)
{
    return fixture.args.check.map((arg) => FillText(arg, { dir, pull }));
}

function run(args)
{
    return spawnSync(process.execPath, args, { encoding: FILES.encoding });
}

function checkPull(dir, pull = OWN_PULL)
{
    return run([
        TOOL,
        ...checkArgs(dir, pull),
    ]);
}

function withTree(options, body)
{
    const dir = tree(options);
    try
    {
        body(dir);
    }
    finally
    {
        rmSync(dir, { recursive: true, force: true });
    }
}

function fragmentText(template)
{
    return FillText(template, { link: LINK });
}

function expectText(template, pull = OWN_PULL)
{
    return FillText(template, { pull });
}

function assertFails(result, expected = null)
{
    assert.equal(result.status, EXIT.fail, result.stdout + result.stderr);
    if (expected !== null)
    {
        assert.ok(result.stdout.includes(expected), result.stdout);
    }
}

test(fixture.names.passes, () =>
{
    withTree({ fragment: fragmentText(fixture.fragments.good) }, (dir) =>
    {
        const result = checkPull(dir);
        assert.equal(result.status, EXIT.pass, result.stdout + result.stderr);
        assert.ok(result.stdout.includes(expectText(fixture.expect.pass)), result.stdout);
        const door = run([
            VERDICT,
            fixture.args.verdictSeparator,
            process.execPath,
            TOOL,
            ...checkArgs(dir, OWN_PULL),
        ]);
        assert.equal(door.status, EXIT.pass, door.stdout + door.stderr);
    });
});

test(fixture.names.malformed, () =>
{
    withTree({ fragment: fragmentText(fixture.fragments.noBullet) }, (dir) =>
    {
        assertFails(checkPull(dir));
    });
});

test(fixture.names.parserRefuses, () =>
{
    withTree({ fragment: fragmentText(fixture.fragments.noBold) }, (dir) =>
    {
        assertFails(checkPull(dir), fixture.expect.refused);
    });
});

test(fixture.names.inChangelog, () =>
{
    withTree({ changelogReceipt: fragmentText(fixture.changelogReceipt) }, (dir) =>
    {
        assertFails(checkPull(dir), expectText(fixture.expect.inChangelog));
    });
});

test(fixture.names.ownTree, () =>
{
    withTree({}, (dir) =>
    {
        const pull = fixture.checkoutOnlyPull;
        assertFails(checkPull(dir, pull), expectText(fixture.expect.missing, pull));
    });
});
