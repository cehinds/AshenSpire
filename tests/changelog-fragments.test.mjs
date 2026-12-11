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
    FillText,
    FoldFragments,
    FoldInto,
    FragmentReceipts,
    StampLine,
} from '../tools/changelog-fragments.mjs';
import fixture from './fixtures/changelog-fragments.json' with { type: 'json' };

const FILES = fixture.files;
const GIT = fixture.git;
const MESSAGES = fixture.messages;
const FIRST = fixture.firstPull;
const SECOND = fixture.secondPull;
const FOLD_OPTIONS = {
    stamp: fixture.stamp,
    today: fixture.today,
};
const OLD_RECEIPT = FillText(fixture.oldReceipt, { url: fixture.url });

function receipt(pull, stamp = null)
{
    const stampText = stamp === null
        ? ''
        : FillText(fixture.stampSuffix, { stamp });
    return FillText(fixture.receipt, {
        pull,
        url: fixture.url,
        stamp: stampText,
    });
}

function asLine(text)
{
    return FillText(fixture.line, { text });
}

function fragment(pull, text = receipt(pull))
{
    return {
        name: FillText(fixture.fragmentName, { pull }),
        text: asLine(text),
    };
}

function changelog(day)
{
    return FillText(fixture.changelog, {
        day,
        old: OLD_RECEIPT,
    });
}

function fragmentPath(dir, pull)
{
    return join(dir, FILES.fragmentDir, FillText(fixture.fragmentFile, { pull }));
}

function stampedLink(pull)
{
    return FillText(fixture.stampedLink, {
        pull,
        stamp: fixture.stamp,
    });
}

function git(cwd, args, values = {})
{
    const filled = args.map((arg) => FillText(arg, values));
    return execFileSync(GIT.program, filled, { cwd, encoding: FILES.encoding });
}

function commitAll(cwd, message)
{
    git(cwd, GIT.add);
    git(cwd, GIT.commit, { message });
}

function scratchRepo()
{
    const dir = mkdtempSync(join(tmpdir(), FILES.scratchPrefix));
    GIT.setup.forEach((args) => git(dir, args));
    writeFileSync(join(dir, FILES.changelog), changelog(fixture.olderDay));
    mkdirSync(join(dir, FILES.fragmentDir));
    writeFileSync(join(dir, FILES.fragmentDir, FILES.readme), FILES.readmeText);
    commitAll(dir, MESSAGES.base);
    return dir;
}

function withRepo(body)
{
    const dir = scratchRepo();
    try
    {
        body(dir);
    }
    finally
    {
        rmSync(dir, { recursive: true, force: true });
    }
}

function openPull(dir, pull, write)
{
    git(dir, GIT.branchOff, { pull });
    write(pull);
    commitAll(dir, FillText(MESSAGES.receipt, { pull }));
    git(dir, GIT.backToDev);
}

function mergePull(dir, pull)
{
    const args = GIT.merge.map((arg) => FillText(arg, { pull }));
    return spawnSync(GIT.program, args, { cwd: dir, encoding: FILES.encoding }).status;
}

// What build-stamp does after each merge: fold the fragments and commit the result.
function stampDev(dir)
{
    const result = FoldInto(dir, fixture.stamp, fixture.today);
    assert.deepEqual(result.problems, []);
    commitAll(dir, FillText(MESSAGES.stamp, { stamp: fixture.stamp }));
    return result;
}

function readChangelog(dir)
{
    return readFileSync(join(dir, FILES.changelog), FILES.encoding);
}

test(fixture.names.foldToday, () =>
{
    const folded = FoldFragments(changelog(fixture.today), [
        fragment(FIRST),
        fragment(SECOND),
    ], FOLD_OPTIONS);
    assert.deepEqual(folded.problems, []);
    assert.deepEqual(folded.pulls, [
        FIRST,
        SECOND,
    ]);
    const expected = FillText(fixture.foldedToday, {
        today: fixture.today,
        first: receipt(FIRST, fixture.stamp),
        second: receipt(SECOND, fixture.stamp),
        old: OLD_RECEIPT,
    });
    assert.equal(folded.text, expected);
});

test(fixture.names.crlf, () =>
{
    const crlf = changelog(fixture.today).replaceAll(fixture.newline, fixture.crlf);
    const folded = FoldFragments(crlf, [fragment(FIRST)], FOLD_OPTIONS);
    const lines = folded.text.split(fixture.newline);
    const heading = FillText(fixture.heading, { day: fixture.today });
    const afterHeading = lines.findIndex((line) => line.startsWith(heading)) + 1;
    assert.equal(lines[afterHeading].trim(), '');
    assert.equal(lines[afterHeading + 1], receipt(FIRST, fixture.stamp));
});

test(fixture.names.newGroup, () =>
{
    const folded = FoldFragments(changelog(fixture.olderDay), [fragment(FIRST)], FOLD_OPTIONS);
    const expected = FillText(fixture.foldedNewGroup, {
        today: fixture.today,
        older: fixture.olderDay,
        first: receipt(FIRST, fixture.stamp),
        old: OLD_RECEIPT,
    });
    assert.equal(folded.text, expected);
});

test(fixture.names.restamp, () =>
{
    const stamped = receipt(FIRST, fixture.stamp);
    assert.equal(StampLine(receipt(FIRST, fixture.authorStamp), fixture.stamp), stamped);
    assert.equal(StampLine(receipt(FIRST), fixture.stamp), stamped);
});

test(fixture.names.malformed, () =>
{
    const text = changelog(fixture.today);
    const folded = FoldFragments(text, [
        fragment(FIRST),
        fragment(SECOND, fixture.malformedText),
    ], FOLD_OPTIONS);
    assert.equal(folded.text, text);
    assert.equal(folded.problems.length, 1);
    const empty = FragmentReceipts(fragment(FIRST, ''));
    assert.deepEqual(empty.problems, [FillText(fixture.emptyProblem, { pull: FIRST })]);
});

test(fixture.names.foldInto, () =>
{
    withRepo((dir) =>
    {
        writeFileSync(fragmentPath(dir, FIRST), asLine(receipt(FIRST)));
        const result = FoldInto(dir, fixture.stamp, fixture.today);
        assert.deepEqual(result.files, [FillText(fixture.fragmentName, { pull: FIRST })]);
        assert.equal(existsSync(fragmentPath(dir, FIRST)), false);
        assert.equal(existsSync(join(dir, FILES.fragmentDir, FILES.readme)), true);
        assert.ok(readChangelog(dir).includes(stampedLink(FIRST)));
    });
});

// THE PROOF the scheme exists for: two pull requests each add a receipt, the first merges
// and is stamped on dev, and the second still merges without a conflict.
test(fixture.names.noConflict, () =>
{
    withRepo((dir) =>
    {
        const writeFragment = (pull) =>
        {
            writeFileSync(fragmentPath(dir, pull), asLine(receipt(pull)));
        };
        openPull(dir, FIRST, writeFragment);
        openPull(dir, SECOND, writeFragment);
        assert.equal(mergePull(dir, FIRST), 0);
        stampDev(dir);
        assert.equal(mergePull(dir, SECOND), 0, MESSAGES.secondConflicted);
        stampDev(dir);
        const text = readChangelog(dir);
        assert.ok(text.includes(stampedLink(FIRST)));
        assert.ok(text.includes(stampedLink(SECOND)));
        assert.equal(existsSync(fragmentPath(dir, SECOND)), false);
    });
});

// The control: the same two pull requests writing into CHANGELOG.md do conflict, so the
// test above can tell a conflict from a clean merge.
test(fixture.names.control, () =>
{
    withRepo((dir) =>
    {
        const writeChangelog = (pull) =>
        {
            const heading = FillText(fixture.headingBlock, { day: fixture.olderDay });
            const added = heading + asLine(receipt(pull, fixture.stamp));
            writeFileSync(join(dir, FILES.changelog), readChangelog(dir).replace(heading, added));
        };
        openPull(dir, FIRST, writeChangelog);
        openPull(dir, SECOND, writeChangelog);
        assert.equal(mergePull(dir, FIRST), 0);
        assert.notEqual(mergePull(dir, SECOND), 0, MESSAGES.controlMerged);
    });
});
