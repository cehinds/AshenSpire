// Finds, reads and writes the game settings the build merged from the old balance files.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

import { FillTemplate } from '../../src/model/textTemplate.js';
import { validateGameSchema } from '../../engine/kernel/gameConfig.js';
import {
    JoinKeyedPath,
    ParseKeyedPath,
    ReadKeyText,
    ValueText,
    WriteKeyText,
} from '../score-studio/contentEditor/keyedPath.js';
import { OldPathToKeyed } from '../score-studio/contentEditor/settingsAlias.js';
import { GuardedWritePath } from './writeGuard.mjs';
import CONFIG from './gameSettings.json' with { type: 'json' };

const REPO_ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...CONFIG.repoRootFromLib,
);

export { JoinKeyedPath, ParseKeyedPath };

/** The repo-relative path of the settings map. */
export const SETTINGS_MAP_PATH = CONFIG.mapPath;

/** The folder under a game's content folder that holds the module settings files. */
export const SETTINGS_SUBFOLDER = CONFIG.contentSubfolder;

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
    try
    {
        return JSON.parse(readText(root, CONFIG.mapPath));
    }
    catch (error)
    {
        if (error.code !== CONFIG.missingCode)
        {
            throw error;
        }
        return CONFIG.emptyMap;
    }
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
    const keyed = OldPathToKeyed(normalized, ReadSettingsMap(root));
    return keyed === null
        ? null
        : ParseKeyedPath(keyed);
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
    if (parsed.key === undefined)
    {
        return ResolveBalanceAlias(path, root);
    }
    if (!IsSettingsFile(parsed.file, root))
    {
        throw new Error(FillTemplate(CONFIG.messages.keyedOutsideSettings, {
            file: parsed.file,
            folder: ReadSettingsMap(root).folder,
        }));
    }
    return parsed;
}

/**
 * True when a repo file sits in the settings folder the map names.
 * @param {string} file
 * @param {string} [root]
 * @returns {boolean}
 */
export function IsSettingsFile(file, root = REPO_ROOT)
{
    const { folder } = ReadSettingsMap(root);
    return Boolean(folder) && file.startsWith(folder + CONFIG.folderJoin);
}

function requireFile(stem, root)
{
    const file = SettingsFileFor(stem, root);
    if (file === undefined)
    {
        throw new Error(FillTemplate(CONFIG.messages.unknownStem, { stem }));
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

/**
 * The repo-relative schema file that checks a module settings file.
 * @param {string} file The repo-relative settings file.
 * @param {string} [root]
 * @returns {string}
 */
export function SchemaFileFor(file, root = REPO_ROOT)
{
    const module = posix.basename(file, CONFIG.settingsSuffix);
    return posix.join(ReadSettingsMap(root).schemaFolder, `${module}${CONFIG.schemaSuffix}`);
}

function sourceLabel(module)
{
    return posix.join(CONFIG.contentSubfolder, `${module}${CONFIG.settingsSuffix}`);
}

function parseModuleFile(text, file)
{
    try
    {
        return JSON.parse(text);
    }
    catch (error)
    {
        throw new Error(FillTemplate(CONFIG.messages.badJson, {
            file,
            error: error.message,
        }));
    }
}

function checkAgainstSchema(
    root,
    map,
    module,
    value,
)
{
    const schemaPath = posix.join(map.schemaFolder, `${module}${CONFIG.schemaSuffix}`);
    try
    {
        validateGameSchema(
            value,
            JSON.parse(readText(root, schemaPath)),
            module,
        );
    }
    catch (error)
    {
        throw new Error(FillTemplate(CONFIG.messages.badSchema, {
            file: sourceLabel(module),
            error: error.message,
        }));
    }
}

/**
 * Throws when a module settings file's value breaks its schema; `file` is the repo-relative
 * settings file.
 * @param {string} root
 * @param {string} file
 * @param {unknown} value
 * @returns {void}
 */
export function CheckSettingsFile(
    root,
    file,
    value,
)
{
    const module = posix.basename(file, CONFIG.settingsSuffix);
    checkAgainstSchema(
        root,
        ReadSettingsMap(root),
        module,
        value,
    );
}

function rejectStrayFiles(folder, map)
{
    const listed = Object.keys(map.modules).map((module) => `${module}${CONFIG.settingsSuffix}`);
    const stray = readdirSync(folder).find((name) => !listed.includes(name));
    if (stray !== undefined)
    {
        throw new Error(FillTemplate(CONFIG.messages.strayFile, { file: sourceLabel(stray) }));
    }
}

function readModuleSources(
    root,
    srcDir,
    map,
    module,
)
{
    const label = sourceLabel(module);
    const path = join(
        srcDir,
        CONFIG.contentSubfolder,
        `${module}${CONFIG.settingsSuffix}`,
    );
    if (!existsSync(path))
    {
        throw new Error(FillTemplate(CONFIG.messages.missingModule, { file: label }));
    }
    const value = parseModuleFile(readFileSync(path, CONFIG.encoding), label);
    checkAgainstSchema(
        root,
        map,
        module,
        value,
    );
    return map.modules[module].map((key) => ({
        name: key,
        file: JoinKeyedPath(label, key),
        data: value[key],
    }));
}

/**
 * Every setting the build reads from the module settings files under a game's content folder, in
 * map order, each checked against its module schema; [] when the folder has no settings folder.
 * @param {string} root
 * @param {string} srcDir The game's content folder.
 * @returns {{ name: string, file: string, data: unknown }[]}
 */
export function ReadSettingsSources(root, srcDir)
{
    const folder = join(srcDir, CONFIG.contentSubfolder);
    if (!existsSync(folder))
    {
        return [];
    }
    const map = ReadSettingsMap(root);
    rejectStrayFiles(folder, map);
    return Object.keys(map.modules).flatMap((module) =>
        readModuleSources(
            root,
            srcDir,
            map,
            module,
        )
    );
}

/**
 * The authored value of one setting key in this repo (not a temp tree).
 * @param {string} stem
 * @returns {unknown}
 */
export function ReadAuthoredSetting(stem)
{
    return ReadSettingsValue(REPO_ROOT, stem);
}

/**
 * The { file, key } a repo path names, reading an old balance path as its keyed path.
 * @param {string} root
 * @param {string} path
 * @returns {{ file: string, key?: string }}
 */
function repoTarget(root, path)
{
    return ResolveBalanceAlias(path, root) ?? ParseKeyedPath(path);
}

/**
 * The text of a repo path: a plain file's text, or a keyed path's value as pretty JSON text;
 * null when the file or the key is missing.
 * @param {string} root
 * @param {string} path
 * @returns {string | null}
 */
export function ReadKeyedFileText(root, path)
{
    const target = repoTarget(root, path);
    const file = join(root, ...target.file.split(posix.sep));
    if (!existsSync(file))
    {
        return null;
    }
    const text = readFileSync(file, CONFIG.encoding);
    if (target.key === undefined)
    {
        return text;
    }
    try
    {
        return ReadKeyText(text, target);
    }
    catch
    {
        return null;
    }
}

/**
 * Writes a plain file's text, or replaces one key's value of a module settings file with the
 * JSON `text`; the file's other keys stay as they are.
 * @param {string} root
 * @param {string} path
 * @param {string} text
 * @returns {void}
 */
export function WriteKeyedFileText(
    root,
    path,
    text,
)
{
    const target = repoTarget(root, path);
    const file = GuardedWritePath(root, CONFIG.writeGuardLabel)(target.file);
    const written = target.key === undefined
        ? text
        : WriteKeyText(
            readFileSync(file, CONFIG.encoding),
            target,
            text,
        );
    writeFileSync(
        file,
        written,
        CONFIG.encoding,
    );
}

/**
 * The parsed JSON of a repo path, plain or keyed; null when the file or the key is missing.
 * @param {string} root
 * @param {string} path
 * @returns {unknown}
 */
export function ReadRepoJson(root, path)
{
    const text = ReadKeyedFileText(root, path);
    return text === null
        ? null
        : JSON.parse(text);
}

/**
 * Writes a document to a repo path, plain or keyed; a keyed path replaces that key only.
 * @param {string} root
 * @param {string} path
 * @param {unknown} doc
 * @returns {void}
 */
export function WriteRepoJson(
    root,
    path,
    doc,
)
{
    WriteKeyedFileText(
        root,
        path,
        ValueText(doc),
    );
}
