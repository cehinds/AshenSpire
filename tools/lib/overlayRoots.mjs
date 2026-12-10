// Where a build tool reads and writes: the repository, or a project overlay's copy and out folders.
// A tool takes --source-root and --out-root (names in the overlay registry); with neither, every
// read and write is in the repository as before.
import {
    isAbsolute,
    join,
    relative,
    resolve,
    sep,
} from 'node:path';
import { GameIdFromArgs } from './gamePaths.mjs';
import {
    IsShadowedPath,
    OverlayConfig,
    OverlayError,
    OverlayMessageKeys,
    OverlayWords,
} from '../project-overlay-config.mjs';

const {
    flags,
    parentStep,
    pathSeparator,
} = OverlayWords;
const NO_VALUE = null;

function flagValue(argv, flag)
{
    const index = argv.indexOf(flag);
    if (index < 0)
    {
        return NO_VALUE;
    }
    const value = argv[index + 1];
    if (!value || value.startsWith(flags.prefix))
    {
        throw OverlayError(OverlayMessageKeys.flagNeedsValue, { flag });
    }
    return resolve(value);
}

/**
 * True for the flag names that point a tool at an overlay.
 * @param {string} argument One command-line argument.
 * @returns {boolean} Whether a tool's own argument loop should skip it and its value.
 */
export function IsOverlayFlag(argument)
{
    return argument === flags.sourceRoot || argument === flags.outRoot;
}

function repoRoots(repoRoot)
{
    return {
        repoRoot,
        sourceRoot: repoRoot,
        outRoot: repoRoot,
        overlay: false,
        config: null,
    };
}

/**
 * The roots a tool works in, from its command line.
 * @param {string[]} argv The tool's arguments.
 * @param {string} repoRoot The repository root.
 * @returns {object} repoRoot, sourceRoot, outRoot, overlay and the expanded overlay registry.
 */
export function OverlayRootsFromArgs(argv, repoRoot)
{
    const sourceRoot = flagValue(argv, flags.sourceRoot);
    const outRoot = flagValue(argv, flags.outRoot);
    if (sourceRoot === NO_VALUE && outRoot === NO_VALUE)
    {
        return repoRoots(repoRoot);
    }
    if (sourceRoot === NO_VALUE || outRoot === NO_VALUE)
    {
        throw OverlayError(OverlayMessageKeys.flagsTogether);
    }
    return {
        repoRoot,
        sourceRoot,
        outRoot,
        overlay: true,
        config: OverlayConfig(GameIdFromArgs(argv)),
    };
}

/**
 * The root a repo-relative path is read from: the overlay's copy for a shadowed path, else the
 * repository.
 * @param {object} roots From OverlayRootsFromArgs.
 * @param {string} path A repo-relative path with forward slashes.
 * @returns {string} The absolute root folder.
 */
export function SourceRootFor(roots, path)
{
    const shadowed = roots.overlay && IsShadowedPath(roots.config, path);
    return shadowed
        ? roots.sourceRoot
        : roots.repoRoot;
}

/**
 * The absolute path a repo-relative path is read from.
 * @param {object} roots From OverlayRootsFromArgs.
 * @param {string} path A repo-relative path with forward slashes.
 * @returns {string} The absolute path.
 */
export function SourcePathFor(roots, path)
{
    return join(SourceRootFor(roots, path), ...path.split(pathSeparator));
}

function isInside(folder, path)
{
    const step = relative(folder, path);
    const [firstPart] = step.split(sep);
    return !isAbsolute(step) && firstPart !== parentStep;
}

/**
 * Throws unless a write lands inside the overlay folders; does nothing outside overlay mode.
 * @param {object} roots From OverlayRootsFromArgs.
 * @param {string} path The absolute path about to be written.
 * @returns {string} The same path, so a call can wrap it.
 */
export function AssertWritable(roots, path)
{
    if (!roots.overlay)
    {
        return path;
    }
    const full = resolve(path);
    const allowed = [roots.sourceRoot, roots.outRoot].some((folder) => isInside(folder, full));
    if (!allowed)
    {
        throw OverlayError(OverlayMessageKeys.outsideOverlay, { path: full });
    }
    return path;
}
