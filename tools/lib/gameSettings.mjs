// Finds, reads and writes the game settings the build merged from the old balance files.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    JoinKeyedPath,
    ParseKeyedPath,
    ReadKeyText,
    WriteKeyText,
} from '../score-studio/contentEditor/keyedPath.js';
import CONFIG from './gameSettings.json' with { type: 'json' };

const REPO_ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '..',
    '..',
);

export { JoinKeyedPath, ParseKeyedPath };

function readText(root, file)
{
    return readFileSync(join(root, ...file.split(posix.sep)), CONFIG.encoding);
}

/**
 * The settings map: { folder, schemaFolder, modules } read from the game's settingsMap.json.
 * @param {string} [root]
 * @returns {{ folder: string, schemaFolder: string, modules: Record<string, string[]> }}
 */
export function ReadSettingsMap(root = REPO_ROOT)
{
    return JSON.parse(readText(root, CONFIG.mapPath));
}

/**
 * The module that holds a setting key, or undefined when the map does not list it.
 * @param {string} stem
 * @param {string} [root]
 * @returns {string | undefined}
 */
export function ModuleForStem(stem, root = REPO_ROOT)
{
    const { modules } = ReadSettingsMap(root);
    return Object.keys(modules).find((module) => modules[module].includes(stem));
}

/**
 * The repo-relative settings file path of a setting key, or undefined when it is not mapped.
 * @param {string} stem
 * @param {string} [root]
 * @returns {string | undefined}
 */
export function SettingsFileFor(stem, root = REPO_ROOT)
{
    const module = ModuleForStem(stem, root);
    if (module === undefined)
    {
        return undefined;
    }
    const { folder } = ReadSettingsMap(root);
    return posix.join(folder, `${module}${CONFIG.settingsSuffix}`);
}

/**
 * The keyed path `<settings file>#<stem>` of a setting key, or undefined when it is not mapped.
 * @param {string} stem
 * @param {string} [root]
 * @returns {string | undefined}
 */
export function KeyedPathFor(stem, root = REPO_ROOT)
{
    const file = SettingsFileFor(stem, root);
    return file === undefined
        ? undefined
        : JoinKeyedPath(file, stem);
}

/**
 * Where an old `balance<Name>.json` path now lives, as { file, key }; null for any other path.
 * @param {string} path
 * @param {string} [root]
 * @returns {{ file: string, key: string } | null}
 */
export function ResolveBalanceAlias(path, root = REPO_ROOT)
{
    const normalized = String(path).replaceAll(win32.sep, posix.sep);
    const folder = CONFIG.oldFolders.find((candidate) => normalized.startsWith(candidate));
    if (folder === undefined)
    {
        return null;
    }
    const name = normalized.slice(folder.length);
    if (name.includes(posix.sep) || !name.endsWith(CONFIG.settingsSuffix))
    {
        return null;
    }
    const stem = name.slice(0, -CONFIG.settingsSuffix.length);
    const file = SettingsFileFor(stem, root);
    return file === undefined
        ? null
        : {
            file,
            key: stem,
        };
}

/**
 * The { file, key } a path names: a keyed path as written, an old balance path through the
 * alias; null for a path that is neither.
 * @param {string} path
 * @param {string} [root]
 * @returns {{ file: string, key: string } | null}
 */
export function ResolveSettingsTarget(path, root = REPO_ROOT)
{
    const parsed = ParseKeyedPath(path);
    return parsed.key === undefined
        ? ResolveBalanceAlias(path, root)
        : parsed;
}

function requireFile(stem, root)
{
    const file = SettingsFileFor(stem, root);
    if (file === undefined)
    {
        throw new Error(CONFIG.messages.unknownStem.replace(CONFIG.stemToken, stem));
    }
    return file;
}

/**
 * The value of one setting key, read from its module settings file.
 * @param {string} root
 * @param {string} stem
 * @returns {unknown}
 */
export function ReadSettingsValue(root, stem)
{
    const file = requireFile(stem, root);
    return JSON.parse(ReadKeyText(readText(root, file), {
        file,
        key: stem,
    }));
}

/**
 * Replaces one setting key's value in its module settings file; the other keys stay as they are.
 * @param {string} root
 * @param {string} stem
 * @param {unknown} value
 * @returns {string} The repo-relative settings file written.
 */
export function WriteSettingsValue(
    root,
    stem,
    value,
)
{
    const file = requireFile(stem, root);
    const text = WriteKeyText(
        readText(root, file),
        {
            file,
            key: stem,
        },
        JSON.stringify(value),
    );
    writeFileSync(
        join(root, ...file.split(posix.sep)),
        text,
        CONFIG.encoding,
    );
    return file;
}
