// tests/score-studio-desktop-workspace.test.mjs — workspace seed, merge and copy-to-repo rules
// (desktop/studio/lib/workspace.js). Cases are tables; each runs in its own temp dir.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const Workspace = require('../desktop/studio/lib/workspace.js');

const IGNORE = ['.art-cache/'];
const BACKUP_PREFIX = 'workspace-backup-';
const TARGET_FILE = 'content/a.json';
const IGNORED_FILE = '.art-cache/pack.bin';
const MISSING = null;

const MERGE_CASES = [
    {
        name: 'unchanged since old snapshot is replaced',
        old: 'v1',
        next: 'v2',
        work: 'v1',
        bucket: 'replaced',
        final: 'v2',
    },
    {
        name: 'edited by the user is kept',
        old: 'v1',
        next: 'v2',
        work: 'mine',
        bucket: 'kept',
        final: 'mine',
    },
    {
        name: 'new upstream file is added',
        old: MISSING,
        next: 'v2',
        work: MISSING,
        bucket: 'added',
        final: 'v2',
    },
    {
        name: 'deleted by the user comes back',
        old: 'v1',
        next: 'v2',
        work: MISSING,
        bucket: 'added',
        final: 'v2',
    },
    {
        name: 'removed upstream and unedited is deleted',
        old: 'v1',
        next: MISSING,
        work: 'v1',
        bucket: 'deleted',
        final: MISSING,
    },
    {
        name: 'removed upstream but edited is kept',
        old: 'v1',
        next: MISSING,
        work: 'mine',
        bucket: 'kept',
        final: 'mine',
    },
    {
        name: 'already equal to new is left alone',
        old: 'v1',
        next: 'v2',
        work: 'v2',
        bucket: null,
        final: 'v2',
    },
    {
        name: 'new upstream file the user also made is kept',
        old: MISSING,
        next: 'v2',
        work: 'mine',
        bucket: 'kept',
        final: 'mine',
    },
];

function Sha(text)
{
    return createHash('sha256').update(text).digest('hex');
}

function NewDir(label)
{
    return mkdtempSync(join(tmpdir(), `studio-${label}-`));
}

function Put(dir, relativePath, text)
{
    const file = join(dir, relativePath);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
}

function ListOf(entries)
{
    const list = {};
    Object.entries(entries).forEach(([relativePath, text]) =>
    {
        list[relativePath] = Sha(text);
    });
    return list;
}

function Read(dir, relativePath)
{
    const file = join(dir, relativePath);
    return existsSync(file) ? readFileSync(file, 'utf8') : MISSING;
}

for (const testCase of MERGE_CASES)
{
    test(`MergeSnapshot: ${testCase.name}`, () =>
    {
        const workspaceDir = NewDir('ws');
        const snapshotDir = NewDir('snap');
        const oldEntries = testCase.old === MISSING ? {} : { [TARGET_FILE]: testCase.old };
        const newEntries = testCase.next === MISSING ? {} : { [TARGET_FILE]: testCase.next };
        if (testCase.work !== MISSING)
        {
            Put(workspaceDir, TARGET_FILE, testCase.work);
        }
        if (testCase.next !== MISSING)
        {
            Put(snapshotDir, TARGET_FILE, testCase.next);
        }
        const result = Workspace.MergeSnapshot({
            workspaceDir,
            oldFiles: ListOf(oldEntries),
            newFiles: ListOf(newEntries),
            newSnapshotDir: snapshotDir,
            ignore: IGNORE,
            backupPrefix: BACKUP_PREFIX,
        });
        ['replaced', 'added', 'kept', 'deleted'].forEach((bucket) =>
        {
            const expected = bucket === testCase.bucket ? [TARGET_FILE] : [];
            assert.deepEqual(result[bucket], expected, bucket);
        });
        assert.equal(Read(workspaceDir, TARGET_FILE), testCase.final);
        rmSync(workspaceDir, { recursive: true, force: true });
        rmSync(snapshotDir, { recursive: true, force: true });
    });
}

test('MergeSnapshot never touches ignored prefixes', () =>
{
    const workspaceDir = NewDir('ws');
    const snapshotDir = NewDir('snap');
    Put(workspaceDir, IGNORED_FILE, 'cache');
    Put(snapshotDir, IGNORED_FILE, 'upstream');
    const result = Workspace.MergeSnapshot({
        workspaceDir,
        oldFiles: ListOf({ [IGNORED_FILE]: 'cache' }),
        newFiles: ListOf({ [IGNORED_FILE]: 'upstream' }),
        newSnapshotDir: snapshotDir,
        ignore: IGNORE,
        backupPrefix: BACKUP_PREFIX,
    });
    assert.deepEqual(result, { replaced: [], added: [], kept: [], deleted: [] });
    assert.equal(Read(workspaceDir, IGNORED_FILE), 'cache');
});

test('MergeSnapshot skips paths that climb out of the workspace', () =>
{
    const workspaceDir = NewDir('ws');
    const snapshotDir = NewDir('snap');
    const escape = '../escape.txt';
    Put(snapshotDir, 'escape.txt', 'x');
    const result = Workspace.MergeSnapshot({
        workspaceDir,
        oldFiles: {},
        newFiles: { [escape]: Sha('x') },
        newSnapshotDir: snapshotDir,
        ignore: IGNORE,
        backupPrefix: BACKUP_PREFIX,
    });
    assert.deepEqual(result.added, []);
    assert.equal(existsSync(join(workspaceDir, '..', 'escape.txt')), false);
});

const UNSAFE_PATHS = [
    '..\\escape.txt',
    'a\\b.txt',
    '/abs/file.txt',
    'C:/Windows/file.txt',
    'C:file.txt',
    'a//b.txt',
    'a/../b.txt',
    'a/b/',
    '',
];

test('IsSafePath rejects backslashes, absolute paths, empty segments and ..', () =>
{
    UNSAFE_PATHS.forEach((unsafe) => assert.equal(Workspace.IsSafePath(unsafe), false, unsafe));
    assert.equal(Workspace.IsSafePath('games/ashenspire/content/a.json'), true);
});

function TreeOf(dir, relativeDir = '')
{
    const tree = {};
    readdirSync(join(dir, relativeDir), { withFileTypes: true }).forEach((entry) =>
    {
        const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
        if (entry.isDirectory())
        {
            tree[`${relativePath}/`] = null;
            Object.assign(tree, TreeOf(dir, relativePath));
            return;
        }
        tree[relativePath] = readFileSync(join(dir, relativePath), 'utf8');
    });
    return tree;
}

// Three upstream changes: two replace unedited files, one adds a file in a new folder.
function TransactionFixture()
{
    const parentDir = NewDir('txn');
    const workspaceDir = join(parentDir, 'ws');
    const snapshotDir = join(parentDir, 'snap');
    const oldEntries = { 'a.json': 'v1', 'b.json': 'v1', 'gone.json': 'v1' };
    const newEntries = { 'a.json': 'v2', 'b.json': 'v2', 'new/dir/c.json': 'v2' };
    Object.entries(oldEntries).forEach(([file, text]) => Put(workspaceDir, file, text));
    Object.entries(newEntries).forEach(([file, text]) => Put(snapshotDir, file, text));
    const options = {
        workspaceDir,
        oldFiles: ListOf(oldEntries),
        newFiles: ListOf(newEntries),
        newSnapshotDir: snapshotDir,
        ignore: IGNORE,
        backupPrefix: BACKUP_PREFIX,
    };
    return { parentDir, workspaceDir, snapshotDir, options };
}

function BackupFolders(parentDir)
{
    return readdirSync(parentDir).filter((name) => name.startsWith(BACKUP_PREFIX));
}

test('MergeSnapshot: a failure mid-merge restores the workspace byte for byte', () =>
{
    const { parentDir, workspaceDir, options } = TransactionFixture();
    const before = TreeOf(workspaceDir);
    let copies = 0;
    const failingSystem = {
        copyFileSync(source, target)
        {
            copies += 1;
            if (copies === 3)
            {
                throw new Error('disk full');
            }
            copyFileSync(source, target);
        },
    };
    assert.throws(
        () => Workspace.MergeSnapshot({ ...options, fileSystem: failingSystem }),
        /disk full/,
    );
    assert.deepEqual(TreeOf(workspaceDir), before);
    assert.deepEqual(BackupFolders(parentDir), []);
});

test('MergeSnapshot: a folder where a file must go aborts before anything changes', () =>
{
    const { parentDir, workspaceDir, options } = TransactionFixture();
    mkdirSync(join(workspaceDir, 'new'), { recursive: true });
    writeFileSync(join(workspaceDir, 'new', 'dir'), 'a file where the folder goes');
    const before = TreeOf(workspaceDir);
    assert.throws(() => Workspace.MergeSnapshot(options), /is a file in your workspace/);
    assert.deepEqual(TreeOf(workspaceDir), before);
    assert.deepEqual(BackupFolders(parentDir), []);
});

test('MergeSnapshot: a folder of your files at a file path aborts before any change', () =>
{
    const { workspaceDir, options } = TransactionFixture();
    rmSync(join(workspaceDir, 'b.json'));
    Put(workspaceDir, 'b.json/notes.txt', 'mine');
    const before = TreeOf(workspaceDir);
    assert.throws(() => Workspace.MergeSnapshot(options), /is a folder in your workspace/);
    assert.deepEqual(TreeOf(workspaceDir), before);
});

function ReshapeFixture(oldEntries, newEntries)
{
    const parentDir = NewDir('reshape');
    const workspaceDir = join(parentDir, 'ws');
    const snapshotDir = join(parentDir, 'snap');
    Object.entries(oldEntries).forEach(([file, text]) => Put(workspaceDir, file, text));
    Object.entries(newEntries).forEach(([file, text]) => Put(snapshotDir, file, text));
    const options = {
        workspaceDir,
        oldFiles: ListOf(oldEntries),
        newFiles: ListOf(newEntries),
        newSnapshotDir: snapshotDir,
        ignore: IGNORE,
        backupPrefix: BACKUP_PREFIX,
    };
    return { workspaceDir, options };
}

test('MergeSnapshot: an unedited file the update turns into a folder is replaced', () =>
{
    const { workspaceDir, options } = ReshapeFixture(
        { 'tools/helper': 'old' },
        { 'tools/helper/index.js': 'new' },
    );
    const result = Workspace.MergeSnapshot(options);
    assert.deepEqual(result.deleted, ['tools/helper']);
    assert.equal(Read(workspaceDir, 'tools/helper/index.js'), 'new');
});

test('MergeSnapshot: a folder the update turns into a file is replaced', () =>
{
    const { workspaceDir, options } = ReshapeFixture(
        { 'tools/helper/index.js': 'old' },
        { 'tools/helper': 'new' },
    );
    Workspace.MergeSnapshot(options);
    assert.equal(Read(workspaceDir, 'tools/helper'), 'new');
});

test('MergeSnapshot: a nested folder the update turns into a file is replaced', () =>
{
    const { workspaceDir, options } = ReshapeFixture(
        { 'tools/helper/sub/index.js': 'old' },
        { 'tools/helper': 'new' },
    );
    Workspace.MergeSnapshot(options);
    assert.equal(Read(workspaceDir, 'tools/helper'), 'new');
});

test('MergeSnapshot: a failed nested folder-to-file update restores the old tree', () =>
{
    const { workspaceDir, options } = ReshapeFixture(
        { 'tools/helper/sub/index.js': 'old' },
        { 'tools/helper': 'new' },
    );
    const before = TreeOf(workspaceDir);
    const failingSystem = {
        copyFileSync()
        {
            throw new Error('disk full');
        },
    };
    assert.throws(
        () => Workspace.MergeSnapshot({ ...options, fileSystem: failingSystem }),
        /disk full/,
    );
    assert.deepEqual(TreeOf(workspaceDir), before);
});

test('MergeSnapshot: a case-only rename keeps the file under its new name', () =>
{
    const { workspaceDir, options } = ReshapeFixture(
        { 'tools/Helper.js': 'same' },
        { 'tools/helper.js': 'same' },
    );
    const result = Workspace.MergeSnapshot(options);
    assert.equal(Read(workspaceDir, 'tools/helper.js'), 'same');
    assert.ok(readdirSync(join(workspaceDir, 'tools')).includes('helper.js'));
    // Case-insensitive disks report a replacement, case-sensitive ones an addition.
    assert.deepEqual([...result.replaced, ...result.added], ['tools/helper.js']);
});

test('MergeSnapshot: an edited file the update turns into a folder still aborts', () =>
{
    const { workspaceDir, options } = ReshapeFixture(
        { 'tools/helper': 'old' },
        { 'tools/helper/index.js': 'new' },
    );
    Put(workspaceDir, 'tools/helper', 'edited');
    assert.throws(() => Workspace.MergeSnapshot(options), /is a file in your workspace/);
    assert.equal(Read(workspaceDir, 'tools/helper'), 'edited');
});

test('MergeSnapshot: a successful merge leaves no backup folder', () =>
{
    const { parentDir, workspaceDir, options } = TransactionFixture();
    const result = Workspace.MergeSnapshot(options);
    assert.deepEqual(result.added, ['new/dir/c.json']);
    assert.deepEqual(result.deleted, ['gone.json']);
    assert.equal(Read(workspaceDir, 'a.json'), 'v2');
    assert.deepEqual(BackupFolders(parentDir), []);
});

test('SeedWorkspace copies every listed file', () =>
{
    const workspaceDir = NewDir('ws');
    const snapshotDir = NewDir('snap');
    const entries = { 'a/one.txt': 'one', 'two.txt': 'two' };
    Object.entries(entries).forEach(([path, text]) => Put(snapshotDir, path, text));
    const copied = Workspace.SeedWorkspace(snapshotDir, ListOf(entries), workspaceDir);
    assert.deepEqual(copied.sort(), Object.keys(entries).sort());
    assert.equal(Read(workspaceDir, 'a/one.txt'), 'one');
});

const COPY_CASES = [
    {
        name: 'edited file with an untouched repo copies',
        base: 'v1',
        work: 'mine',
        repo: 'v1',
        out: 'copied',
        repoAfter: 'mine',
    },
    {
        name: 'repo also changed is a conflict',
        base: 'v1',
        work: 'mine',
        repo: 'theirs',
        out: 'conflicts',
        repoAfter: 'theirs',
    },
    {
        name: 'repo already holds the edit is copied',
        base: 'v1',
        work: 'mine',
        repo: 'mine',
        out: 'copied',
        repoAfter: 'mine',
    },
    {
        name: 'missing in repo copies',
        base: 'v1',
        work: 'mine',
        repo: MISSING,
        out: 'copied',
        repoAfter: 'mine',
    },
    {
        name: 'unedited file is not listed',
        base: 'v1',
        work: 'v1',
        repo: 'v1',
        out: null,
        repoAfter: 'v1',
    },
];

for (const testCase of COPY_CASES)
{
    test(`CopyEditsToRepo: ${testCase.name}`, () =>
    {
        const workspaceDir = NewDir('ws');
        const repoDir = NewDir('repo');
        Put(workspaceDir, TARGET_FILE, testCase.work);
        if (testCase.repo !== MISSING)
        {
            Put(repoDir, TARGET_FILE, testCase.repo);
        }
        const result = Workspace.CopyEditsToRepo({
            workspaceDir,
            repoDir,
            baseFiles: ListOf({ [TARGET_FILE]: testCase.base }),
            ignore: IGNORE,
            backupPrefix: BACKUP_PREFIX,
        });
        ['copied', 'conflicts'].forEach((bucket) =>
        {
            const expected = bucket === testCase.out ? [TARGET_FILE] : [];
            assert.deepEqual(result[bucket], expected, bucket);
        });
        assert.equal(Read(repoDir, TARGET_FILE), testCase.repoAfter);
    });
}

const NEW_FILE = 'games/ashenspire/content/studio/cards.json';
const NEW_FILE_CASES = [
    { name: 'new file the repo lacks is copied', repo: MISSING, out: 'copied' },
    { name: 'new file the repo holds identically is copied', repo: 'new', out: 'copied' },
    { name: 'new file the repo holds differently is a conflict', repo: 'theirs', out: 'conflicts' },
];

for (const testCase of NEW_FILE_CASES)
{
    test(`CopyEditsToRepo: ${testCase.name}`, () =>
    {
        const workspaceDir = NewDir('ws');
        const repoDir = NewDir('repo');
        Put(workspaceDir, NEW_FILE, 'new');
        Put(workspaceDir, IGNORED_FILE, 'cache');
        if (testCase.repo !== MISSING)
        {
            Put(repoDir, NEW_FILE, testCase.repo);
        }
        const result = Workspace.CopyEditsToRepo({
            workspaceDir,
            repoDir,
            baseFiles: ListOf({ [TARGET_FILE]: 'v1' }),
            ignore: IGNORE,
            backupPrefix: BACKUP_PREFIX,
        });
        assert.deepEqual(result[testCase.out], [NEW_FILE]);
        assert.equal(existsSync(join(repoDir, IGNORED_FILE)), false, 'ignored files stay out');
    });
}

test('ChangedFiles lists new workspace files beside edited base files', () =>
{
    const workspaceDir = NewDir('ws');
    Put(workspaceDir, NEW_FILE, 'new');
    Put(workspaceDir, TARGET_FILE, 'mine');
    Put(workspaceDir, IGNORED_FILE, 'cache');
    const changed = Workspace.ChangedFiles(workspaceDir, ListOf({ [TARGET_FILE]: 'v1' }), IGNORE);
    assert.deepEqual(changed.sort(), [TARGET_FILE, NEW_FILE].sort());
});

test('ChangedFiles skips ignored prefixes and missing files', () =>
{
    const workspaceDir = NewDir('ws');
    Put(workspaceDir, IGNORED_FILE, 'changed');
    const base = ListOf({ [IGNORED_FILE]: 'orig', [TARGET_FILE]: 'orig' });
    assert.deepEqual(Workspace.ChangedFiles(workspaceDir, base, IGNORE), []);
});

const MARKERS = ['tools/serve.mjs', 'games/ashenspire/content'];
const REPO_CASES = [
    { name: 'every marker present', make: MARKERS, expected: true },
    { name: 'one marker missing', make: [MARKERS[0]], expected: false },
];

for (const testCase of REPO_CASES)
{
    test(`IsRepoFolder: ${testCase.name}`, () =>
    {
        const dir = NewDir('repo');
        testCase.make.forEach((marker) => Put(dir, `${marker}/.keep`, ''));
        assert.equal(Workspace.IsRepoFolder(dir, MARKERS), testCase.expected);
    });
}
