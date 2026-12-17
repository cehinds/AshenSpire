// Where an old balance<Name>.json path now lives, as a keyed path. Browser-safe: it takes the
// settings map as data, and the map is read by whoever calls it (a fetch, or the file system).
import config from './settingsAlias.json' with { type: 'json' };
import apiConfig from './contentApi.json' with { type: 'json' };
import { JoinKeyedPath, ParseKeyedPath, ReadKeyText } from './keyedPath.js';

const CONTENT_FOLDER = `${apiConfig.offline.probeFolder}${config.pathSeparator}`;
const OLD_FOLDERS = [CONTENT_FOLDER, ...config.oldSourceFolders];
const MAP_PATH = `${CONTENT_FOLDER}${config.mapFromContent}`;

let mapPromise = null;

/**
 * The keyed path of an old balance path, or null for any other path.
 * @param {string} path
 * @param {{ folder: string, modules: Record<string, string[]> }} map
 * @returns {string | null}
 */
export function OldPathToKeyed(path, map)
{
    const text = String(path);
    const folder = OLD_FOLDERS.find((candidate) => text.startsWith(candidate));
    const name = folder === undefined
        ? ''
        : text.slice(folder.length);
    if (!name.endsWith(config.settingsSuffix) || name.includes(config.pathSeparator))
    {
        return null;
    }
    const stem = name.slice(0, -config.settingsSuffix.length);
    const module = Object.keys(map.modules).find((candidate) =>
        map.modules[candidate].includes(stem)
    );
    return module === undefined
        ? null
        : JoinKeyedPath(
            `${map.folder}${config.pathSeparator}${module}${config.settingsSuffix}`,
            stem,
        );
}

/**
 * The same path as a keyed path: a keyed path as written, an old balance path through the map.
 * @param {string} path
 * @param {{ folder: string, modules: Record<string, string[]> }} map
 * @returns {string}
 */
export function KeyedPathOf(path, map)
{
    return ParseKeyedPath(path).key === undefined
        ? OldPathToKeyed(path, map) ?? path
        : path;
}

/**
 * The settings map, fetched once from the site; an empty map when it cannot be read.
 * @returns {Promise<{ folder: string, modules: Record<string, string[]> }>}
 */
export function LoadSettingsMap()
{
    mapPromise ??= fetch(new URL(`${config.repoRootFromHere}${MAP_PATH}`, import.meta.url))
        .then((response) => response.json())
        .catch(() => config.emptyMap);
    return mapPromise;
}

/** Forgets the fetched map, so a test can give another. */
export function ResetSettingsMap()
{
    mapPromise = null;
}

/**
 * The current JSON text of one key of a settings file, fetched from the site; null when it
 * cannot be read.
 * @param {string} keyedPath
 * @returns {Promise<string | null>}
 */
export async function FetchKeyText(keyedPath)
{
    const target = ParseKeyedPath(keyedPath);
    try
    {
        const response = await fetch(
            new URL(`${config.repoRootFromHere}${target.file}`, import.meta.url),
        );
        return ReadKeyText(await response.text(), target);
    }
    catch
    {
        return null;
    }
}
