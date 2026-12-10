// `tools/receipts.mjs --root <dir>` reads CHANGELOG.md and changelog.d/ from <dir>, not
// from the tool's own checkout. pr-restamp runs dev's copy of this tool against a pull
// request's worktree, so the root override is what keeps the check on that tree.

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

const TOOLS = join(dirname(fileURLToPath(import.meta.url)), '..', 'tools');
const TOOL = join(TOOLS, 'receipts.mjs');
const VERDICT = join(TOOLS, 'verdict.mjs');
const PULL = 'https://github.com/cehinds/AshenSpire/pull/';
const OWN_PULL = '987654';
const OTHER_RECEIPT = `- **Other** ([#1](${PULL}1), \`0.7.1.5\`).`;

function tree({ changelogReceipt = OTHER_RECEIPT, fragment = null } = {})
{
    const dir = mkdtempSync(join(tmpdir(), 'receipts-root-'));
    const changelog = `# Changelog\n\n## 2026-10-13\n\n${changelogReceipt}\n`;
    writeFileSync(join(dir, 'CHANGELOG.md'), changelog);
    writeFileSync(join(dir, 'buildordinal.json'), JSON.stringify({ release: '0.7.1', ordinal: 5 }));
    if (fragment !== null)
    {
        mkdirSync(join(dir, 'changelog.d'));
        writeFileSync(join(dir, 'changelog.d', `${OWN_PULL}.md`), fragment);
    }
    return dir;
}

function checkPull(dir, pull = OWN_PULL)
{
    return spawnSync(process.execPath, [
        TOOL,
        '--check',
        '--pr',
        pull,
        '--root',
        dir,
    ], { encoding: 'utf8' });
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

test('--root reads the fragment from the given tree: an unstamped fragment passes', () =>
{
    const fragment = `- **Fixture** ([#${OWN_PULL}](${PULL}${OWN_PULL})). Prose.\n`;
    withTree({ fragment }, (dir) =>
    {
        const result = checkPull(dir);
        assert.equal(result.status, 0, result.stdout + result.stderr);
        assert.match(result.stdout, /PASS\s+#987654 has a receipt in changelog\.d\/987654\.md/);
        const door = spawnSync(process.execPath, [
            VERDICT,
            '--',
            process.execPath,
            TOOL,
            '--check',
            '--pr',
            OWN_PULL,
            '--root',
            dir,
        ], { encoding: 'utf8' });
        assert.equal(door.status, 0, door.stdout + door.stderr);
    });
});

test('--root: a malformed fragment fails', () =>
{
    const link = `[#${OWN_PULL}](${PULL}${OWN_PULL})`;
    const fragment = `Fixture prose that links ${link} but is no bullet\n`;
    withTree({ fragment }, (dir) =>
    {
        const result = checkPull(dir);
        assert.equal(result.status, 1, result.stdout + result.stderr);
    });
});

test('--root: a fragment the changelog parser refuses fails before merge', () =>
{
    const link = `[#${OWN_PULL}](${PULL}${OWN_PULL})`;
    const fragment = `- Fixture with no bold summary (${link}). Prose.\n`;
    withTree({ fragment }, (dir) =>
    {
        const result = checkPull(dir);
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assert.match(result.stdout, /about-changelog refuses the folded receipt/);
    });
});

test('--root: a receipt written into CHANGELOG.md fails as not a fragment', () =>
{
    const link = `[#${OWN_PULL}](${PULL}${OWN_PULL})`;
    const changelogReceipt = `- **Fixture** (${link}, \`0.7.1.5\`). Prose.`;
    withTree({ changelogReceipt }, (dir) =>
    {
        const result = checkPull(dir);
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assert.match(result.stdout, /receipt is in CHANGELOG\.md, not in changelog\.d\/987654\.md/);
    });
});

test('--root does not look at the tool checkout: a number only it names is not found', () =>
{
    withTree({}, (dir) =>
    {
        const result = checkPull(dir, '1930');
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assert.match(result.stdout, /#1930 carries no receipt fragment/);
    });
});
