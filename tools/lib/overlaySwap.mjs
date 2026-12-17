// Replaces a project's live overlay folder with a finished build. On Windows a folder that antivirus
// or the indexer is scanning refuses to rename, so each step retries, then falls back to copying.
import {
    cpSync,
    existsSync,
    readdirSync,
    renameSync,
    rmSync,
    statSync,
} from 'node:fs';
import { join } from 'node:path';

const DEFAULT_OPS = Object.freeze({
    rename: renameSync,
    remove: rmSync,
    copy: cpSync,
    exists: existsSync,
    list: readdirSync,
    isFolder: (path) => statSync(path).isDirectory(),
    sleep: (milliseconds) => new Promise((done) => setTimeout(done, milliseconds)),
});

function withOps(ops)
{
    return {
        ...DEFAULT_OPS,
        ...ops,
    };
}

function isRetryable(error, settings)
{
    return settings.retryCodes.includes(error?.code);
}

async function renameWithRetry(from, to, settings, ops)
{
    for (let attempt = 0; ; attempt += 1)
    {
        try
        {
            ops.rename(from, to);
            return;
        }
        catch (error)
        {
            const delay = settings.retryDelaysMs[attempt];
            if (delay === undefined || !isRetryable(error, settings))
            {
                throw error;
            }
            await ops.sleep(delay);
        }
    }
}

function removeOptions(settings)
{
    return {
        recursive: true,
        force: true,
        maxRetries: settings.removeRetries,
        retryDelay: settings.removeRetryDelayMs,
    };
}

/**
 * Removes a folder, retrying while Windows holds it; throws if it stays locked.
 * @param {string} folder The folder to remove.
 * @param {object} settings The registry's swap settings.
 * @param {object} [ops] File operations, for tests.
 */
export function RemoveFolder(folder, settings, ops)
{
    withOps(ops).remove(folder, removeOptions(settings));
}

/**
 * Removes a leftover folder; one that stays locked is skipped, as the next build clears it.
 * @param {string} folder The folder to remove.
 * @param {object} settings The registry's swap settings.
 * @param {object} [ops] File operations, for tests.
 */
export function RemoveFolderQuietly(folder, settings, ops)
{
    try
    {
        RemoveFolder(folder, settings, ops);
    }
    catch
    {
        // Left for the next build to clear.
    }
}

function pruneExtras(source, target, ops, settings)
{
    for (const name of ops.list(target))
    {
        const keptPath = join(source, name);
        const targetPath = join(target, name);
        if (!ops.exists(keptPath))
        {
            ops.remove(targetPath, removeOptions(settings));
        }
        else if (ops.isFolder(targetPath))
        {
            pruneExtras(keptPath, targetPath, ops, settings);
        }
    }
}

function copyOver(source, target, settings, ops)
{
    ops.copy(source, target, {
        recursive: true,
        force: true,
    });
    pruneExtras(source, target, ops, settings);
}

function restoreLive(folders, settings, ops)
{
    if (ops.exists(folders.base))
    {
        return Promise.resolve();
    }
    return renameWithRetry(folders.old, folders.base, settings, ops);
}

async function swapByRename(folders, settings, ops)
{
    if (ops.exists(folders.base))
    {
        await renameWithRetry(folders.base, folders.old, settings, ops);
    }
    try
    {
        await renameWithRetry(folders.next, folders.base, settings, ops);
    }
    catch (error)
    {
        await restoreLive(folders, settings, ops);
        throw error;
    }
}

/**
 * Puts the finished build in place of the live folder. The live folder is renamed aside and the
 * build renamed in, each retried; if renaming still fails the build is copied into the live
 * folder. A failed swap leaves the previous live folder (or the build, copied whole) in place.
 * @param {{ base: string, next: string, old: string }} folders From OverlayFolders.
 * @param {object} settings The registry's swap settings.
 * @param {object} [ops] File operations, for tests.
 * @returns {Promise<void>} Done when the live folder holds the build.
 */
export async function SwapFolderIn(folders, settings, ops)
{
    const fileOps = withOps(ops);
    RemoveFolderQuietly(folders.old, settings, fileOps);
    try
    {
        await swapByRename(folders, settings, fileOps);
    }
    catch (error)
    {
        if (!isRetryable(error, settings))
        {
            throw error;
        }
        copyOver(folders.next, folders.base, settings, fileOps);
    }
    RemoveFolderQuietly(folders.old, settings, fileOps);
    RemoveFolderQuietly(folders.next, settings, fileOps);
}
