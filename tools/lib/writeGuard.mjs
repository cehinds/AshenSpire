// The one gate for local writes: repo-relative paths that cannot escape, follow a link or leave the
// configured allowlist, and the loopback test every write route uses.
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MergeSettings } from '../../engine/core/settings/merge.js';
import config from './writeGuard.json' with { type: 'json' };

const MODULE_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const LOCAL_HOST_PATTERN = new RegExp(config.localHostPattern);

function fillMessage(template, values)
{
    return Object.entries(values).reduce(
        (text, [token, value]) =>
        {
            return text.replaceAll(
                token,
                value,
            );
        },
        template,
    );
}

function guardMessage(
    template,
    label,
    requestedPath,
)
{
    return fillMessage(
        template,
        {
            [config.tokens.label]: label,
            [config.tokens.path]: requestedPath,
        },
    );
}

function isInsideDirectory(baseDirectory, targetPath)
{
    const relativePath = relative(baseDirectory, targetPath);
    const isParent = relativePath === config.parentSegment;
    const startsAbove = relativePath.startsWith(`${config.parentSegment}${sep}`);

    return !isAbsolute(relativePath) && !isParent && !startsAbove;
}

// lstat must run before any existence check: existsSync follows a link,
// so a dangling link looks absent even though a later write follows it.
function linkStatOrNull(part)
{
    try
    {
        return lstatSync(part);
    }
    catch (error)
    {
        if (error.code === config.missingFileCode)
        {
            return null;
        }

        throw error;
    }
}

function requireSafePart(part, guard)
{
    const stat = linkStatOrNull(part);

    if (!stat)
    {
        return;
    }

    if (stat.isSymbolicLink())
    {
        throw new Error(guardMessage(
            config.messages.symlink,
            guard.label,
            guard.relativePath,
        ));
    }

    if (!isInsideDirectory(guard.realRoot, realpathSync(part)))
    {
        throw new Error(guardMessage(
            config.messages.resolvesOutside,
            guard.label,
            guard.relativePath,
        ));
    }
}

function readJsonOrNull(path)
{
    try
    {
        return JSON.parse(readFileSync(
            path,
            config.textEncoding,
        ));
    }
    catch (error)
    {
        if (error.code === config.missingFileCode)
        {
            return null;
        }

        throw error;
    }
}

function badRootError(allowedRoot)
{
    return new Error(fillMessage(
        config.messages.badRoot,
        { [config.tokens.root]: String(allowedRoot) },
    ));
}

// An allowlist entry must name something strictly inside its base folder; the folder itself
// or anything outside it would switch the allowlist off.
function confinedPath(baseDirectory, entry)
{
    const entryPath = resolve(
        baseDirectory,
        entry,
    );
    const isBase = relative(baseDirectory, entryPath) === '';

    if (isAbsolute(entry) || isBase || !isInsideDirectory(baseDirectory, entryPath))
    {
        throw badRootError(entry);
    }

    return entryPath;
}

function activeGameDirectory(root)
{
    const activeGame = readJsonOrNull(resolve(
        root,
        config.files.activeGame,
    ));
    const gameId = activeGame?.[config.activeGameKey];

    if (!gameId)
    {
        return null;
    }

    const gameFolder = config.files.gameFolder.replaceAll(
        config.gameToken,
        gameId,
    );

    return resolve(
        root,
        gameFolder,
    );
}

// A game's roots stay inside its own folder, so content a game can edit cannot widen the list.
function gameRootsOf(root)
{
    const gameDirectory = activeGameDirectory(root);

    if (!gameDirectory)
    {
        return [];
    }

    const game = readJsonOrNull(resolve(
        gameDirectory,
        config.files.gameFile,
    ));
    const gameRoots = game?.[config.gameStudioKey]?.[config.rootsKey] ?? [];

    return gameRoots.map((gameRoot) =>
    {
        return relative(
            root,
            confinedPath(gameDirectory, gameRoot),
        );
    });
}

function appsettingsOf(root)
{
    const base = readJsonOrNull(resolve(
        root,
        config.files.appsettings,
    ));
    const local = readJsonOrNull(resolve(
        root,
        config.files.appsettingsLocal,
    ));

    return MergeSettings(
        base ?? {},
        local ?? {},
    );
}

function requireMode(mode)
{
    if (Object.values(config.modes).includes(mode))
    {
        return mode;
    }

    throw new Error(fillMessage(
        config.messages.badMode,
        { [config.tokens.mode]: String(mode) },
    ));
}

function allowedDirectories(root, allowedRoots)
{
    return allowedRoots.map((allowedRoot) =>
    {
        return confinedPath(
            root,
            allowedRoot,
        );
    });
}

function checkWritable(
    root,
    target,
    directories,
    guard,
)
{
    GuardedRepoPath(root, guard.label)(guard.relativePath);
    requireAllowed(
        target,
        directories,
        guard,
    );
}

// Warn mode logs a refusal and lets the write through; enforce rethrows it.
function reportRefusal(
    error,
    mode,
    warn,
)
{
    if (mode !== config.modes.warn)
    {
        throw error;
    }

    warn(`${config.warnPrefix}${error.message}`);
}

function requireAllowed(
    target,
    directories,
    guard,
)
{
    const isAllowed = directories.some((directory) =>
    {
        return isInsideDirectory(
            directory,
            target,
        );
    });

    if (isAllowed)
    {
        return;
    }

    throw new Error(guardMessage(
        config.messages.outsideAllowlist,
        guard.label,
        guard.relativePath,
    ));
}

/**
 * The repository folder this module belongs to.
 * @returns {string} Absolute path of the repository root.
 */
export function RepoRoot()
{
    return resolve(
        MODULE_DIRECTORY,
        config.repoFromModule,
    );
}

/**
 * A resolver for repository-relative paths that refuses an escape or a symbolic link on the path.
 * @param {string} rootDir Repository root.
 * @param {string} label Starts every refusal message.
 * @returns {(relativePath: string) => string} Resolves a path or throws.
 */
export function GuardedRepoPath(rootDir, label)
{
    const root = resolve(rootDir);
    const realRoot = realpathSync(root);

    return (relativePath) =>
    {
        const target = resolve(
            root,
            relativePath,
        );

        if (!isInsideDirectory(root, target))
        {
            throw new Error(guardMessage(
                config.messages.escapes,
                label,
                relativePath,
            ));
        }

        const guard = {
            realRoot,
            label,
            relativePath,
        };

        for (let part = target; part !== root; part = dirname(part))
        {
            requireSafePart(
                part,
                guard,
            );
        }

        return target;
    };
}

/**
 * The allowlist and the security.writeAllowlist mode configured for a repository.
 * @param {string} [rootDir] Repository root; the module's own repository by default.
 * @returns {{ mode: string, allowedRoots: string[] }} The write guard settings.
 */
export function WriteGuardSettings(rootDir = RepoRoot())
{
    const root = resolve(rootDir);
    const appsettings = appsettingsOf(root);
    const guardSettings = appsettings[config.appsettingsGuardKey];
    const switches = appsettings[config.appsettingsSwitchesKey];
    const studioRoots = guardSettings?.[config.rootsKey] ?? [];
    const mode = switches?.[config.switchKey] ?? config.defaultMode;

    return {
        mode: requireMode(mode),
        allowedRoots: [
            ...gameRootsOf(root),
            ...studioRoots,
        ],
    };
}

/**
 * Throws unless a path is inside an allowed root of the repository; warn mode logs instead.
 * @param {string} requestedPath Path from a request, relative to the root or absolute.
 * @param {string[]} allowedRoots Repo-relative roots from config.
 * @param {{ root?: string, mode?: string, label?: string, warn?: Function }} [options] Seams.
 * @returns {string} The resolved absolute path.
 */
export function AssertWritable(
    requestedPath,
    allowedRoots,
    options = {},
)
{
    const root = resolve(options.root ?? RepoRoot());
    const mode = requireMode(options.mode ?? config.modes.enforce);
    const directories = allowedDirectories(
        root,
        allowedRoots,
    );
    const target = resolve(
        root,
        requestedPath,
    );

    try
    {
        checkWritable(
            root,
            target,
            directories,
            {
                label: options.label ?? config.defaultLabel,
                relativePath: requestedPath,
            },
        );
    }
    catch (error)
    {
        reportRefusal(
            error,
            mode,
            options.warn ?? console.warn,
        );
    }

    return target;
}

/**
 * A resolver for write targets: GuardedRepoPath, then AssertWritable with the configured allowlist.
 * @param {string} rootDir Repository root.
 * @param {string} [label] Starts every refusal message.
 * @param {{ warn?: Function }} [options] Seams.
 * @returns {(relativePath: string) => string} Resolves a writable path or throws.
 */
export function GuardedWritePath(
    rootDir,
    label = config.defaultLabel,
    options = {},
)
{
    const root = resolve(rootDir);
    const pathOf = GuardedRepoPath(
        root,
        label,
    );
    const settings = WriteGuardSettings(root);

    return (relativePath) =>
    {
        const target = pathOf(relativePath);

        return AssertWritable(
            target,
            settings.allowedRoots,
            {
                root,
                label,
                mode: settings.mode,
                warn: options.warn,
            },
        );
    };
}

/**
 * The address an editor-write server binds: a loopback host stays, anything else becomes localhost.
 * @param {string|undefined} host The requested bind host; unset means every interface.
 * @param {boolean} editorWrite Whether the server answers write routes.
 * @returns {string|undefined} The host to bind.
 */
export function EditorBindHost(host, editorWrite)
{
    if (!editorWrite || config.editorBindHosts.includes(host))
    {
        return host;
    }

    return config.editorBindHosts[0];
}

/**
 * True for a request from a loopback socket that names a localhost Host.
 * @param {import('node:http').IncomingMessage} req The request.
 * @returns {boolean} Whether a write route may answer it.
 */
export function IsLocalRequest(req)
{
    const remoteAddress = req.socket?.remoteAddress ?? '';
    const hostHeader = req.headers?.host ?? '';
    const isLoopback = config.loopbackAddresses.includes(remoteAddress);

    return isLoopback && LOCAL_HOST_PATTERN.test(hostHeader);
}
