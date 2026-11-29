// Pure helpers for the Score Studio desktop snapshot: file selection, hashing, manifest.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

const PATH_SEPARATOR = '/';
const MANIFEST_SCHEMA = 1;
const HASH_ALGORITHM = 'sha256';
const HASH_ENCODING = 'hex';
const TEXT_ENCODING = 'utf8';
// Static imports, re-exports and import('...') with a relative specifier.
const IMPORT_PATTERNS = Object.freeze([
    /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/g,
    /import\(\s*['"](\.[^'"]+)['"]\s*\)/g,
]);

function IsUnderRoot(filePath, root)
{
    return filePath.startsWith(root + PATH_SEPARATOR);
}

function IsExcluded(filePath, excludePrefixes)
{
    return excludePrefixes.some((prefix) => filePath.startsWith(prefix));
}

export function SelectSnapshotFiles(paths, snapshotConfig)
{
    const { roots, allTopLevelFiles, exclude } = snapshotConfig;
    return paths.filter((filePath) =>
    {
        if (IsExcluded(filePath, exclude))
        {
            return false;
        }
        const inRoot = roots.some((root) => IsUnderRoot(filePath, root));
        const topLevel = allTopLevelFiles && !filePath.includes(PATH_SEPARATOR);
        return inRoot || topLevel;
    });
}

function RelativeImports(source)
{
    return IMPORT_PATTERNS.flatMap((pattern) =>
    {
        return [...source.matchAll(pattern)].map((match) => match[1]);
    });
}

function ImportTargets(root, filePath)
{
    const source = readFileSync(join(root, filePath), TEXT_ENCODING);
    return RelativeImports(source).map((specifier) =>
    {
        return posix.normalize(posix.join(posix.dirname(filePath), specifier));
    });
}

/**
 * Adds every tracked file the selection imports (transitively), so modules the Studio
 * loads from outside the snapshot roots, such as shared test helpers, ship too.
 */
export function AddImportClosure(root, selected, trackedPaths, extensions)
{
    const tracked = new Set(trackedPaths);
    const result = new Set(selected);
    const queue = [...selected];
    while (queue.length)
    {
        const filePath = queue.pop();
        if (!extensions.some((extension) => filePath.endsWith(extension)))
        {
            continue;
        }
        for (const target of ImportTargets(root, filePath))
        {
            if (tracked.has(target) && !result.has(target))
            {
                result.add(target);
                queue.push(target);
            }
        }
    }
    return [...result].sort();
}

export function Sha256Hex(bytes)
{
    return createHash(HASH_ALGORITHM).update(bytes).digest(HASH_ENCODING);
}

export function HashFiles(root, paths)
{
    const hashes = {};
    for (const filePath of [...paths].sort())
    {
        hashes[filePath] = Sha256Hex(readFileSync(join(root, filePath)));
    }
    return hashes;
}

export function BuildManifest(details)
{
    const { channel, version, commit, builtAt, shellVersion, asset, sha256, bytes } = details;
    return {
        schema: MANIFEST_SCHEMA,
        channel,
        version,
        commit,
        builtAt,
        shellVersion,
        snapshot: { asset, sha256, bytes },
    };
}
