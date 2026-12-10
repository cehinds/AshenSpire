// Resolves a game's content folder and the old paths that still point at it.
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
