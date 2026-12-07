// src/model/pathRegistry.js — centralized JSON-backed repository path resolver shared by
// src/** models and tools/** CLI/Studio scripts so no file or folder path is ever hardcoded.
import { studioPathRegistry } from '../content/generated/studioPathRegistry.js';

const {
    files: FILES,
    folders: FOLDERS,
    groups: GROUPS,
    bundles: BUNDLES,
    tools: TOOLS,
    rebuildSteps: REBUILD_STEPS,
    extensions: EXTENSIONS,
    prefixes: PREFIXES,
    numbers: NUMS,
    flags: FLAGS,
} = studioPathRegistry;

/** Returns the full frozen path registry metadata (encoding, numbers, flags, patterns, etc.). */
export function GetPathConfig()
{
    return studioPathRegistry;
}

/** Resolves a registered repository file path by logical key. */
export function GetRepoPath(key)
{
    const found = FILES[key];
    if (!found)
    {
        throw new Error(`Unknown repo path key '${key}' in studioPathRegistry.json`);
    }
    return found;
}

/** Resolves a registered repository folder path by logical key. */
export function GetRepoFolder(key)
{
    const found = FOLDERS[key];
    if (!found)
    {
        throw new Error(`Unknown repo folder key '${key}' in studioPathRegistry.json`);
    }
    return found;
}

/** Resolves a registered tool script path by logical key. */
export function GetToolPath(key)
{
    const found = TOOLS[key];
    if (!found)
    {
        throw new Error(`Unknown tool path key '${key}' in studioPathRegistry.json`);
    }
    return found;
}

/** Joins a registered folder key with a filename and optional extension key (`json` | `csv`). */
export function JoinRepoPath(folderKey, fileName, extKey = null)
{
    const folder = GetRepoFolder(folderKey);
    const ext = extKey ? (EXTENSIONS[extKey] || '') : '';
    return `${folder}${PREFIXES.pathSlash}${fileName}${ext}`;
}

/** Resolves a named group of logical file keys into an array of repository paths. */
export function GetPathGroup(groupKey)
{
    const keys = GROUPS[groupKey];
    if (!Array.isArray(keys))
    {
        throw new Error(`Unknown path group '${groupKey}' in studioPathRegistry.json`);
    }
    return keys.map(GetRepoPath);
}

/** Resolves a named group of logical folder keys into an array of repository folder paths. */
export function GetFolderGroup(groupKey)
{
    const keys = GROUPS[groupKey];
    if (!Array.isArray(keys))
    {
        throw new Error(`Unknown folder group '${groupKey}' in studioPathRegistry.json`);
    }
    return keys.map(GetRepoFolder);
}

/** Resolves a named bundle map (`{ field: fileKey }`) into `{ field: repoPath }`. */
export function GetPathBundleMap(bundleKey)
{
    const bundle = BUNDLES[bundleKey];
    if (!bundle || typeof bundle !== 'object')
    {
        throw new Error(`Unknown path bundle '${bundleKey}' in studioPathRegistry.json`);
    }
    return Object.fromEntries(
        Object.entries(bundle).map(([field, fileKey]) => [field, GetRepoPath(fileKey)]),
    );
}

/** Resolves a named rebuild pipeline into `[[toolScriptPath, ...args]]`. */
export function GetRebuildCommands(domainKey)
{
    const steps = REBUILD_STEPS[domainKey];
    if (!Array.isArray(steps))
    {
        throw new Error(`Unknown rebuild domain '${domainKey}' in studioPathRegistry.json`);
    }
    return steps.map(step => [
        GetToolPath(step[NUMS.zero]),
        ...step.slice(NUMS.one),
    ]);
}

/** Returns true when `repoPath` resides directly inside the registered folder key. */
export function PathInFolder(repoPath, folderKey)
{
    if (typeof repoPath !== 'string')
    {
        return FLAGS.no;
    }
    const folder = GetRepoFolder(folderKey);
    const prefix = folder.endsWith(PREFIXES.pathSlash)
        ? folder
        : `${folder}${PREFIXES.pathSlash}`;
    return repoPath.startsWith(prefix);
}

/** Returns true when `repoPath` ends with the registered extension key (`json` | `csv`). */
export function PathHasExtension(repoPath, extKey)
{
    if (typeof repoPath !== 'string')
    {
        return FLAGS.no;
    }
    const ext = EXTENSIONS[extKey];
    return Boolean(ext) && repoPath.endsWith(ext);
}
