// The overlay swap survives Windows briefly locking a folder: it retries the rename, then copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    renameSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fixture from './fixtures/overlay-swap.json' with { type: 'json' };
import { SwapFolderIn } from '../tools/lib/overlaySwap.mjs';

const FOLDER_PREFIX = 'overlay-swap-';

function writeFiles(folder, files)
{
    mkdirSync(folder, { recursive: true });
    for (const [name, text] of Object.entries(files))
    {
        writeFileSync(join(folder, name), text);
    }
}

function makeFolders()
{
    const parent = mkdtempSync(join(tmpdir(), FOLDER_PREFIX));
    const folders = {
        parent,
        base: join(parent, 'project'),
        next: join(parent, 'project.next'),
        old: join(parent, 'project.old'),
    };
    writeFiles(folders.base, fixture.liveFiles);
    writeFiles(folders.next, fixture.nextFiles);
    return folders;
}

function failingRename(failures, code)
{
    const state = { failuresLeft: failures };
    const rename = (from, to) =>
    {
        if (state.failuresLeft > 0)
        {
            state.failuresLeft -= 1;
            throw Object.assign(new Error(code), { code });
        }
        renameSync(from, to);
    };
    return {
        state,
        rename,
    };
}

function liveText(folders, name)
{
    return readFileSync(join(folders.base, name), 'utf8');
}

test('a rename that fails a few times is retried and the build goes live', async () =>
{
    const folders = makeFolders();
    const { rename, state } = failingRename(fixture.failuresBeforeSuccess, fixture.failureCode);
    await SwapFolderIn(folders, fixture.settings, { rename });
    assert.equal(state.failuresLeft, 0);
    assert.equal(liveText(folders, 'live.txt'), 'new');
    assert.equal(existsSync(join(folders.base, 'stale.txt')), false);
    assert.equal(existsSync(folders.next), false);
    assert.equal(existsSync(folders.old), false);
    rmSync(folders.parent, { recursive: true, force: true });
});

test('a rename that never succeeds falls back to copying into the live folder', async () =>
{
    const folders = makeFolders();
    const { rename } = failingRename(Number.MAX_SAFE_INTEGER, fixture.failureCode);
    await SwapFolderIn(folders, fixture.settings, { rename });
    assert.equal(liveText(folders, 'live.txt'), 'new');
    assert.equal(liveText(folders, 'added.txt'), 'added');
    assert.equal(existsSync(join(folders.base, 'stale.txt')), false);
    assert.equal(existsSync(folders.next), false);
    rmSync(folders.parent, { recursive: true, force: true });
});

test('a failure after the live folder moved aside puts it back or fills it', async () =>
{
    const folders = makeFolders();
    let renames = 0;
    const rename = (from, to) =>
    {
        renames += 1;
        if (from === folders.next)
        {
            throw Object.assign(new Error(fixture.failureCode), { code: fixture.failureCode });
        }
        renameSync(from, to);
    };
    await SwapFolderIn(folders, fixture.settings, { rename });
    assert.ok(renames > 1);
    assert.equal(liveText(folders, 'live.txt'), 'new');
    rmSync(folders.parent, { recursive: true, force: true });
});

test('an error that is not a lock is thrown and the live folder is untouched', async () =>
{
    const folders = makeFolders();
    const { rename } = failingRename(1, fixture.otherCode);
    await assert.rejects(SwapFolderIn(folders, fixture.settings, { rename }));
    assert.equal(liveText(folders, 'live.txt'), 'old');
    assert.equal(existsSync(folders.next), true);
    rmSync(folders.parent, { recursive: true, force: true });
});
