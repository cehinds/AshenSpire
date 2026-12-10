// Reads and writes files of the overlay's source copy; every write is checked to stay inside it.
import {
    existsSync,
    mkdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import {
    dirname,
    join,
} from 'node:path';
import { OverlayWords } from './project-overlay-config.mjs';
import { AssertWritable } from './lib/overlayRoots.mjs';

const {
    encoding,
    pathSeparator,
} = OverlayWords;

/**
 * The absolute path of a repo-relative file in the overlay's source copy.
 * @param {object} context The assembly context.
 * @param {string} repoPath The repo-relative path.
 * @returns {string} The absolute path.
 */
export function SourceFilePath(context, repoPath)
{
    return join(context.sourceDir, ...repoPath.split(pathSeparator));
}

/**
 * Writes a whole file into the copy; a path outside the overlay folders throws.
 * @param {object} context The assembly context.
 * @param {string} repoPath The repo-relative path.
 * @param {string} text The file's text.
 * @returns {void}
 */
export function WriteOverlayFile(
    context,
    repoPath,
    text,
)
{
    const target = AssertWritable(context.roots, SourceFilePath(context, repoPath));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text, encoding);
}

/**
 * A file's text from the copy, or null when it is not there.
 * @param {object} context The assembly context.
 * @param {string} repoPath The repo-relative path.
 * @returns {string | null} The text.
 */
export function ReadOverlayFile(context, repoPath)
{
    const target = SourceFilePath(context, repoPath);
    return existsSync(target)
        ? readFileSync(target, encoding)
        : null;
}
