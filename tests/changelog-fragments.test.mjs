// Receipt fragments (tools/changelog-fragments.mjs). A pull request writes its receipt as
// changelog.d/<N>.md and build-stamp folds it into CHANGELOG.md after the merge, so two
// open pull requests share no changelog line and cannot conflict with each other.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    FoldFragments,
    FoldInto,
    FragmentReceipts,
    StampLine,
} from '../tools/changelog-fragments.mjs';

const PULL = 'https://github.com/cehinds/AshenSpire/pull/';
const STAMP = '0.7.5.770';
const TODAY = '2026-12-10';
const OLDER_DAY = '2026-12-09';
const HEADER = '# Changelog\n\nIntro.\n\n';
const OLD_RECEIPT = `- **Old** ([#10](${PULL}10), \`0.7.5.700\`). Prose.`;
const FIRST_PULL = '101';
const SECOND_PULL = '102';

function receipt(pull, stamp = null)
{
    const stampText = stamp === null
        ? ''
        : `, \`${stamp}\``;
    return `- **Change ${pull}** ([#${pull}](${PULL}${pull})${stampText}). Prose.`;
}

function fragment(pull, text = receipt(pull))
{
    return {
        name: `changelog.d/${pull}.md`,
        text: `${text}\n`,
    };
}

function changelog(day)
{
    return `${HEADER}## ${day}\n\n${OLD_RECEIPT}\n`;
}

function git(cwd, args)
{
    return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function gitStatus(cwd, args)
{
    return spawnSync('git', args, { cwd, encoding: 'utf8' }).status;
}

function commitAll(cwd, message)
{
    git(cwd, [
        'add',
        '-A',
    ]);
    git(cwd, [
        'commit',
        '-q',
        '-m',
        message,
    ]);
}

function scratchRepo()
{
    const dir = mkdtempSync(join(tmpdir(), 'changelog-fragments-'));
    git(dir, [
        'init',
        '-q',
        '-b',
        'dev',
    ]);
    git(dir, [
        'config',
        'user.email',
        'fixture@example.invalid',
    ]);
    git(dir, [
        'config',
        'user.name',
        'Fixture',
    ]);
    git(dir, [
        'config',
        'core.autocrlf',
        'false',
    ]);
    writeFileSync(join(dir, 'CHANGELOG.md'), changelog(OLDER_DAY));
    mkdirSync(join(dir, 'changelog.d'));
    writeFileSync(join(dir, 'changelog.d', 'README.md'), '# Receipt fragments\n');
    commitAll(dir, 'base');
    return dir;
}

function openPull(dir, pull, write)
{
    git(dir, [
        'checkout',
        '-q',
        '-b',
        `feature/${pull}`,
        'dev',
    ]);
    write(pull);
    commitAll(dir, `receipt for #${pull}`);
    git(dir, [
        'checkout',
        '-q',
        'dev',
    ]);
}

function mergePull(dir, pull)
{
    return gitStatus(dir, [
        'merge',
        '--no-ff',
        '-q',
        '-m',
        `Merge pull request #${pull} from feature/${pull}`,
        `feature/${pull}`,
    ]);
}

// What build-stamp does after each merge: fold the fragments and commit the result.
function stampDev(dir)
{
    const result = FoldInto(dir, STAMP, TODAY);
    assert.deepEqual(result.problems, []);
    commitAll(dir, `build: stamp ${STAMP} [build-stamp]`);
    return result;
}

test('a fragment folds to the top of today\'s group with the box stamp', () =>
{
    const folded = FoldFragments(changelog(TODAY), [
        fragment(FIRST_PULL),
        fragment(SECOND_PULL),
    ], { stamp: STAMP, today: TODAY });
    assert.deepEqual(folded.problems, []);
    assert.deepEqual(folded.pulls, [
        FIRST_PULL,
        SECOND_PULL,
    ]);
    const expected = `${HEADER}## ${TODAY}\n\n${receipt(SECOND_PULL, STAMP)}\n`
        + `${receipt(FIRST_PULL, STAMP)}\n${OLD_RECEIPT}\n`;
    assert.equal(folded.text, expected);
});

test('a fragment lands below the heading\'s blank line in a CRLF checkout', () =>
{
    const crlf = changelog(TODAY).replaceAll('\n', '\r\n');
    const folded = FoldFragments(crlf, [fragment(FIRST_PULL)], {
        stamp: STAMP,
        today: TODAY,
    });
    const lines = folded.text.split('\n');
    const heading = lines.findIndex((line) => line.startsWith(`## ${TODAY}`));
    assert.equal(lines[heading + 1].trim(), '');
    assert.equal(lines[heading + 2], receipt(FIRST_PULL, STAMP));
});

test('a fragment opens today\'s group when the newest group is older', () =>
{
    const folded = FoldFragments(changelog(OLDER_DAY), [fragment(FIRST_PULL)], {
        stamp: STAMP,
        today: TODAY,
    });
    const expected = `${HEADER}## ${TODAY}\n\n${receipt(FIRST_PULL, STAMP)}\n\n`
        + `## ${OLDER_DAY}\n\n${OLD_RECEIPT}\n`;
    assert.equal(folded.text, expected);
});

test('a stamp the author wrote is replaced by the box', () =>
{
    assert.equal(StampLine(receipt(FIRST_PULL, '0.7.5.1'), STAMP), receipt(FIRST_PULL, STAMP));
    assert.equal(StampLine(receipt(FIRST_PULL), STAMP), receipt(FIRST_PULL, STAMP));
});

test('a malformed fragment folds nothing', () =>
{
    const text = changelog(TODAY);
    const folded = FoldFragments(text, [
        fragment(FIRST_PULL),
        fragment(SECOND_PULL, 'Prose with no bullet and no link'),
    ], { stamp: STAMP, today: TODAY });
    assert.equal(folded.text, text);
    assert.equal(folded.problems.length, 1);
    const empty = FragmentReceipts(fragment(FIRST_PULL, ''));
    assert.deepEqual(empty.problems, ['changelog.d/101.md is empty']);
});

test('FoldInto writes CHANGELOG.md, deletes the fragments and keeps the README', () =>
{
    const dir = scratchRepo();
    try
    {
        writeFileSync(join(dir, 'changelog.d', `${FIRST_PULL}.md`), `${receipt(FIRST_PULL)}\n`);
        const result = FoldInto(dir, STAMP, TODAY);
        assert.deepEqual(result.files, [`changelog.d/${FIRST_PULL}.md`]);
        assert.equal(existsSync(join(dir, 'changelog.d', `${FIRST_PULL}.md`)), false);
        assert.equal(existsSync(join(dir, 'changelog.d', 'README.md')), true);
        const text = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8');
        assert.match(text, /\/pull\/101\), `0\.7\.5\.770`/);
    }
    finally
    {
        rmSync(dir, { recursive: true, force: true });
    }
});

// THE PROOF the scheme exists for: two pull requests each add a receipt, the first merges
// and is stamped on dev, and the second still merges without a conflict.
test('two pull requests with fragments merge one after the other without a conflict', () =>
{
    const dir = scratchRepo();
    try
    {
        const writeFragment = (pull) =>
        {
            writeFileSync(join(dir, 'changelog.d', `${pull}.md`), `${receipt(pull)}\n`);
        };
        openPull(dir, FIRST_PULL, writeFragment);
        openPull(dir, SECOND_PULL, writeFragment);
        assert.equal(mergePull(dir, FIRST_PULL), 0);
        stampDev(dir);
        assert.equal(mergePull(dir, SECOND_PULL), 0, 'the second pull request conflicted');
        stampDev(dir);
        const text = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8');
        assert.match(text, /\/pull\/101\), `0\.7\.5\.770`/);
        assert.match(text, /\/pull\/102\), `0\.7\.5\.770`/);
        assert.equal(existsSync(join(dir, 'changelog.d', `${SECOND_PULL}.md`)), false);
    }
    finally
    {
        rmSync(dir, { recursive: true, force: true });
    }
});

// The control: the same two pull requests writing into CHANGELOG.md do conflict, so the
// test above can tell a conflict from a clean merge.
test('two pull requests writing into CHANGELOG.md conflict, which is why fragments exist', () =>
{
    const dir = scratchRepo();
    try
    {
        const writeChangelog = (pull) =>
        {
            const text = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8');
            const heading = `## ${OLDER_DAY}\n\n`;
            const added = text.replace(heading, `${heading}${receipt(pull, STAMP)}\n`);
            writeFileSync(join(dir, 'CHANGELOG.md'), added);
        };
        openPull(dir, FIRST_PULL, writeChangelog);
        openPull(dir, SECOND_PULL, writeChangelog);
        assert.equal(mergePull(dir, FIRST_PULL), 0);
        assert.notEqual(mergePull(dir, SECOND_PULL), 0, 'the control merged cleanly');
    }
    finally
    {
        rmSync(dir, { recursive: true, force: true });
    }
});
