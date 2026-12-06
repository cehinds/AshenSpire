// Unit tests for Code line diff, Explorer folder changed highlighting, and Git server helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    ComputeLineDiff,
    DiffChangeKind,
    DiffHunkKind,
} from '../tools/score-studio/studio/workspace/code/codeDiff.js';
import {
    ExplorerFiles,
    ExplorerRows,
    RowTypes,
} from '../tools/score-studio/studio/workspace/explorer/explorerModel.js';
import {
    GitCommit,
    GitCreatePr,
    GitFileDiff,
    GitLog,
    GitStatus,
    RunGit,
} from '../tools/studio-git.mjs';

test('ComputeLineDiff identifies added, modified, and deleted lines plus unified hunks', () =>
{
    const base = ['{', '  "name": "Alpha",', '  "cost": 1,', '  "old": true', '}'].join('\n');
    const next = ['{', '  "name": "Beta",', '  "cost": 1,', '  "extra": 2', '}'].join('\n');
    const same = ComputeLineDiff(base, base);
    assert.equal(same.hasChanges, false);
    assert.equal(same.hunks.length, 0);

    const diff = ComputeLineDiff(base, next);
    assert.equal(diff.hasChanges, true);
    assert.equal(diff.changedLines.get(2), DiffChangeKind.modified);
    assert.equal(diff.changedLines.get(4), DiffChangeKind.modified);
    assert.ok(diff.hunks.length >= 1);
    assert.ok(diff.hunks[0].lines.some((row) => row.kind === DiffHunkKind.add));
    assert.ok(diff.hunks[0].lines.some((row) => row.kind === DiffHunkKind.del));

    const added = ComputeLineDiff('a\nb', 'a\nb\nc\nd');
    assert.equal(added.changedLines.get(3), DiffChangeKind.added);
    assert.equal(added.changedLines.get(4), DiffChangeKind.added);
    assert.equal(added.added, 2);

    const removed = ComputeLineDiff('a\nb\nc', 'a\nc');
    assert.equal(removed.removed, 1);
    assert.equal(removed.deletedAfter.has(1), true);
});

test('ExplorerRows marks ancestor folders hasChanged and lists tracked source files', () =>
{
    const files = ExplorerFiles({
        cards: [
            { id: 'c1', name: 'Card One', changed: false },
            { id: 'c2', name: 'Card Two', changed: true },
        ],
        sourceFiles: [
            { path: 'content/source/attributes.json', changed: true },
        ],
    });
    const { rows } = ExplorerRows(files, {
        query: '',
        folded: new Set(['cards', 'content']),
        onlyChanged: false,
        unfold: false,
    });
    const cardsFolder = rows.find((row) => row.type === RowTypes.folder && row.key === 'cards');
    const contentFolder = rows.find((row) => row.type === RowTypes.folder && row.key === 'content');
    assert.equal(cardsFolder?.hasChanged, true);
    assert.equal(contentFolder?.hasChanged, true);
});

test('Git helpers report status, file diff, log, and refuse protected branches & invalid PR bases', async () =>
{
    const dir = mkdtempSync(join(tmpdir(), 'ashen-git-test-'));
    try
    {
        await RunGit(dir, ['init', '-b', 'dev']);
        await RunGit(dir, ['config', 'user.email', 'test@example.com']);
        await RunGit(dir, ['config', 'user.name', 'Test User']);
        writeFileSync(join(dir, 'sample.json'), '{"a":1}\n', 'utf8');
        await RunGit(dir, ['add', 'sample.json']);
        await RunGit(dir, ['commit', '-m', 'Initial']);

        writeFileSync(join(dir, 'sample.json'), '{"a":2}\n', 'utf8');
        writeFileSync(join(dir, 'added.json'), '{"b":3}\n', 'utf8');

        const status = await GitStatus(dir);
        assert.equal(status.ok, true);
        assert.equal(status.branch, 'dev');
        assert.equal(status.files.length, 2);

        const diff = await GitFileDiff(dir, 'sample.json');
        assert.equal(diff.ok, true);
        assert.ok(diff.diff.includes('-"a":1') || diff.diff.includes('-{"a":1}'));
        assert.ok(diff.diff.includes('+{"a":2}'));

        const untrackedDiff = await GitFileDiff(dir, 'added.json');
        assert.equal(untrackedDiff.ok, true);
        assert.ok(untrackedDiff.diff.includes('+{"b":3}'));

        const escapeDiff = await GitFileDiff(dir, '../outside.json');
        assert.equal(escapeDiff.ok, false);

        // Committing directly on protected branch `dev` must be refused.
        const refusedCommit = await GitCommit(dir, { message: 'Direct commit' });
        assert.equal(refusedCommit.ok, false);

        // Switching to a feature branch allows committing.
        await RunGit(dir, ['switch', '-c', 'feature/test-branch']);
        const okCommit = await GitCommit(dir, {
            message: 'Update sample',
            files: ['sample.json'],
        });
        assert.equal(okCommit.ok, true);
        assert.ok(okCommit.commit.length >= 4);

        // PR targeting main or release must be refused.
        const badPr = await GitCreatePr(dir, { title: 'Test', base: 'main' });
        assert.equal(badPr.ok, false);

        const log = await GitLog(dir);
        assert.equal(log.ok, true);
        assert.equal(log.commits[0].subject, 'Update sample');
    }
    finally
    {
        rmSync(dir, { recursive: true, force: true });
    }
});
