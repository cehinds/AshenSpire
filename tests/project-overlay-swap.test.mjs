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

const {
    encoding,
    folderNames,
    settings,
} = fixture;
const FIRST_RENAME_ONLY = 1;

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
    const parent = mkdtempSync(join(tmpdir(), fixture.folderPrefix));
    const folders = {
        parent,
        base: join(parent, folderNames.base),
        next: join(parent, folderNames.next),
        old: join(parent, folderNames.old),
    };
    writeFiles(folders.base, fixture.liveFiles);
    writeFiles(folders.next, fixture.nextFiles);
    return folders;
}

function lockError(code)
{
    return Object.assign(new Error(code), { code });
}

function failingRename(failures, code)
{
    const state = { failuresLeft: failures };
    const rename = (from, to) =>
    {
        if (state.failuresLeft > 0)
        {
            state.failuresLeft -= 1;
            throw lockError(code);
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
    return readFileSync(join(folders.base, name), encoding);
}

function cleanUp(folders)
{
    rmSync(folders.parent, {
        recursive: true,
        force: true,
    });
}

test(fixture.testNames.retried, async () =>
{
    const folders = makeFolders();
    const { rename, state } = failingRename(fixture.failuresBeforeSuccess, fixture.failureCode);
    await SwapFolderIn(folders, settings, { rename });
    assert.equal(state.failuresLeft, 0);
    assert.equal(liveText(folders, fixture.keptName), fixture.newText);
    assert.equal(existsSync(join(folders.base, fixture.staleName)), false);
    assert.equal(existsSync(folders.next), false);
    assert.equal(existsSync(folders.old), false);
    cleanUp(folders);
});

test(fixture.testNames.copied, async () =>
{
    const folders = makeFolders();
    const { rename } = failingRename(fixture.neverSucceeds, fixture.failureCode);
    await SwapFolderIn(folders, settings, { rename });
    assert.equal(liveText(folders, fixture.keptName), fixture.newText);
    assert.equal(liveText(folders, fixture.addedName), fixture.addedText);
    assert.equal(existsSync(join(folders.base, fixture.staleName)), false);
    assert.equal(existsSync(folders.next), false);
    cleanUp(folders);
});

test(fixture.testNames.restored, async () =>
{
    const folders = makeFolders();
    const rename = (from, to) =>
    {
        if (from === folders.next)
        {
            throw lockError(fixture.failureCode);
        }
        renameSync(from, to);
    };
    await SwapFolderIn(folders, settings, { rename });
    assert.equal(liveText(folders, fixture.keptName), fixture.newText);
    cleanUp(folders);
});

test(fixture.testNames.thrown, async () =>
{
    const folders = makeFolders();
    const { rename } = failingRename(FIRST_RENAME_ONLY, fixture.otherCode);
    await assert.rejects(SwapFolderIn(folders, settings, { rename }));
    assert.equal(liveText(folders, fixture.keptName), fixture.oldText);
    assert.equal(existsSync(folders.next), true);
    cleanUp(folders);
});
