// Copies the repository paths an overlay shadows into its source folder.
import {
    cpSync,
    mkdirSync,
} from 'node:fs';
import {
    dirname,
    join,
} from 'node:path';
import { OverlayWords } from '../project-overlay-config.mjs';

const { pathSeparator } = OverlayWords;

function withoutTrailingSeparator(prefix)
{
    return prefix.endsWith(pathSeparator)
        ? prefix.slice(0, -1)
        : prefix;
}

/**
 * Copies every shadowed folder of the repository into a source folder, at the same paths.
 * @param {string} repoRoot The repository root.
 * @param {string[]} shadowPrefixes The expanded shadow prefixes.
 * @param {string} sourceDir The folder to fill; made when missing.
 * @returns {void}
 */
export function CopyShadowSource(
    repoRoot,
    shadowPrefixes,
    sourceDir,
)
{
    for (const prefix of shadowPrefixes)
    {
        const relativePath = withoutTrailingSeparator(prefix);
        const parts = relativePath.split(pathSeparator);
        const target = join(sourceDir, ...parts);
        mkdirSync(dirname(target), { recursive: true });
        cpSync(
            join(repoRoot, ...parts),
            target,
            { recursive: true },
        );
    }
}
