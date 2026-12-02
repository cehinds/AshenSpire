import { readFile, writeFile, readdir, mkdir, unlink } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { PrepareContentText, ResolveEditablePath } from './content-editor-files.mjs';
import { TextHash } from './content-editor-hash.mjs';
import { WithPathLock } from './content-editor-path-lock.mjs';
import { acquire, lockEnv } from './lib/build-lock.mjs';

const ENCODING = 'utf8';
const MISSING = 'ENOENT';
const HOLDER = 'Studio reaction save';

function inside(root, path)
{
    const absolute = resolve(root, path);
    const local = relative(resolve(root), absolute);
    if (!local || local.startsWith('..') || resolve(local) === local)
    {
        throw new Error(`Invalid transaction output: ${path}`);
    }
    return absolute;
}

async function bytesAt(path)
{
    try
    {
        return await readFile(path);
    }
    catch (error)
    {
        if (error.code !== MISSING)
        {
            throw error;
        }
        return null;
    }
}

async function filesUnder(root, folder)
{
    const absolute = inside(root, folder);
    try
    {
        const entries = await readdir(absolute, { withFileTypes: true });
        const nested = await Promise.all(entries.map((entry) =>
        {
            const path = `${folder}/${entry.name}`;
            return entry.isDirectory() ? filesUnder(root, path) : [path];
        }));
        return nested.flat();
    }
    catch (error)
    {
        if (error.code !== MISSING)
        {
            throw error;
        }
        return [];
    }
}

async function outputPaths(root, outputs)
{
    const trees = await Promise.all(outputs.trees.map((tree) => filesUnder(root, tree)));
    return [...new Set([...outputs.files, ...trees.flat()])];
}

async function snapshot(root, outputs)
{
    const entries = await Promise.all((await outputPaths(root, outputs)).map(async (path) =>
    {
        return [path, await bytesAt(inside(root, path))];
    }));
    return new Map(entries);
}

async function restore(root, before, outputs)
{
    const paths = new Set([...before.keys(), ...await outputPaths(root, outputs)]);
    for (const path of paths)
    {
        const absolute = inside(root, path);
        const bytes = before.get(path);
        if (bytes == null)
        {
            await unlink(absolute).catch((error) =>
            {
                if (error.code !== MISSING)
                {
                    throw error;
                }
            });
            continue;
        }
        await mkdir(dirname(absolute), { recursive: true });
        await writeFile(absolute, bytes);
    }
}

function withLocks(paths, task, index = 0)
{
    if (index === paths.length)
    {
        return task();
    }
    return WithPathLock(paths[index], () => withLocks(paths, task, index + 1));
}

async function prepare(root, changes)
{
    const prepared = [];
    for (const change of changes)
    {
        const absolute = ResolveEditablePath(root, change.path);
        const before = await readFile(absolute);
        if (TextHash(before.toString(ENCODING)) !== change.baseHash)
        {
            const error = new Error(`${change.path} changed on disk; reload before saving.`);
            error.stale = true;
            throw error;
        }
        prepared.push({
            path: change.path,
            absolute,
            before,
            text: PrepareContentText(change.text, change.path),
        });
    }
    return prepared;
}

async function commit(root, changes, options, release)
{
    const prepared = await prepare(root, changes);
    await options.validate(prepared);
    const before = await snapshot(root, options.outputs);
    for (const change of prepared)
    {
        before.set(change.path, change.before);
    }
    try
    {
        for (const change of prepared)
        {
            await writeFile(change.absolute, change.text, ENCODING);
        }
        const rebuilt = await options.rebuild(lockEnv(release));
        return { saved: prepared.map((change) => change.path), rebuilt };
    }
    catch (error)
    {
        await restore(root, before, options.outputs);
        throw error;
    }
}

/** Caller holds ContentGate throughout; locks cover hashes, writes, builds and rollback. */
export async function SaveContentTransaction(root, changes, options)
{
    const paths = changes.map((change) => ResolveEditablePath(root, change.path)).sort();
    if (!paths.length || new Set(paths).size !== paths.length)
    {
        throw new Error('A transaction needs distinct source paths.');
    }
    return withLocks(paths, async () =>
    {
        const release = await (options.acquire || acquire)(root, HOLDER);
        try
        {
            return await commit(root, changes, options, release);
        }
        finally
        {
            release();
        }
    });
}
