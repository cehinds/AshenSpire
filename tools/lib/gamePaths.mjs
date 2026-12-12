// Resolves a game's content folder, its module roots and the old paths that still point at them.
import { existsSync, readdirSync } from 'node:fs';
import { join, posix, win32 } from 'node:path';

import CONFIG from './pathAliases.json' with { type: 'json' };

/**
 * The game id a tool runs for: the value after the game flag, or the default game.
 * @param {string[]} argv
 * @returns {string}
 */
export function GameIdFromArgs(argv)
{
    const flagIndex = argv.indexOf(CONFIG.gameFlag);
    if (flagIndex < 0)
    {
        return CONFIG.defaultGame;
    }
    const gameId = argv[flagIndex + 1];
    if (!gameId || gameId.startsWith(CONFIG.flagPrefix))
    {
        throw new Error(CONFIG.missingGameText);
    }
    return gameId;
}

/**
 * The repo-relative folder of a game, with forward slashes.
 * @param {string} [gameId]
 * @returns {string}
 */
export function GameRootPath(gameId = CONFIG.defaultGame)
{
    return CONFIG.gameRootPath.replace(CONFIG.gamePlaceholder, gameId);
}

/**
 * The repo-relative content folder of a game, with forward slashes.
 * @param {string} [gameId]
 * @returns {string}
 */
export function GameContentPath(gameId = CONFIG.defaultGame)
{
    return CONFIG.gameContentPath.replace(CONFIG.gamePlaceholder, gameId);
}

/**
 * The absolute content folder of a game under a repo root.
 * @param {string} root
 * @param {string} [gameId]
 * @returns {string}
 */
export function GameContentDir(root, gameId = CONFIG.defaultGame)
{
    return join(
        root,
        ...GameContentPath(gameId).split(posix.sep),
    );
}

/**
 * A repo-relative path with an old prefix swapped for its new home; other paths come back as
 * they are.
 * @param {string} relativePath
 * @returns {string}
 */
export function ResolvePathAlias(relativePath)
{
    const normalized = relativePath.replaceAll(win32.sep, posix.sep);
    const alias = CONFIG.aliases.find((entry) => normalized.startsWith(entry.from));
    if (!alias)
    {
        return relativePath;
    }
    return `${alias.to}${normalized.slice(alias.from.length)}`;
}

/**
 * The module roots for a game, engine first, as repo-relative paths with forward slashes.
 * @param {string} [gameId]
 * @returns {string[]}
 */
export function ModuleRoots(gameId = CONFIG.defaultGame)
{
    return [
        CONFIG.moduleRoots.engine,
        CONFIG.moduleRoots.game.replace(CONFIG.gamePlaceholder, gameId),
    ];
}

function hasManifest(folder, moduleId)
{
    const manifest = join(
        folder,
        moduleId,
        CONFIG.moduleManifest,
    );
    return existsSync(manifest);
}

function modulesIn(root, moduleRoot)
{
    const folder = join(root, ...moduleRoot.split(posix.sep));
    if (!existsSync(folder))
    {
        return [];
    }
    return readdirSync(folder)
        .filter((id) => hasManifest(folder, id))
        .map((id) => ({
            id,
            path: posix.join(moduleRoot, id),
        }));
}

/**
 * Every module a game runs with, from the engine and game roots, sorted by id.
 * @param {string} root
 * @param {string} [gameId]
 * @returns {{ id: string, path: string }[]}
 */
export function ModuleFolders(root, gameId = CONFIG.defaultGame)
{
    const folders = ModuleRoots(gameId).flatMap((moduleRoot) => modulesIn(root, moduleRoot));
    const ids = folders.map((folder) => folder.id);
    const repeated = ids.find((id, index) => ids.indexOf(id) !== index);
    if (repeated)
    {
        throw new Error(CONFIG.duplicateModuleText.replace(CONFIG.modulePlaceholder, repeated));
    }
    return [...ids].sort().map((id) => folders.find((folder) => folder.id === id));
}

/**
 * The repo-relative folder of one module, or undefined when no root has it.
 * @param {string} root
 * @param {string} moduleId
 * @param {string} [gameId]
 * @returns {string | undefined}
 */
export function ModuleFolder(
    root,
    moduleId,
    gameId = CONFIG.defaultGame,
)
{
    return ModuleFolders(root, gameId).find((folder) => folder.id === moduleId)?.path;
}

function withoutTrailingSlash(path)
{
    return path.endsWith(posix.sep)
        ? path.slice(0, -posix.sep.length)
        : path;
}

/**
 * Text with each aliased new path written back as its old path, so a measure recorded before
 * a move reads the same while the aliases last.
 * @param {string} text
 * @returns {string}
 */
export function TextAtOldPaths(text)
{
    return CONFIG.aliases.reduce(
        (current, alias) =>
            current.replaceAll(
                withoutTrailingSlash(alias.to),
                withoutTrailingSlash(alias.from),
            ),
        text,
    );
}
