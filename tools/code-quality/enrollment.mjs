// Enrolls every file under the policy's auto-enroll folders, so new engine and module files are
// formatted and style-checked without a hand edit. Folders and patterns come from policy.json.
import { existsSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';

function filesUnder(
    repoRoot,
    folder,
    separator,
)
{
    const absolute = join(repoRoot, folder);
    if (!existsSync(absolute))
    {
        return [];
    }
    return readdirSync(absolute, { recursive: true })
        .map(entry => folder + separator + entry.replaceAll(sep, separator));
}

/**
 * Adds every file under the auto-enroll folders to the style-enrolled list.
 * @param {object} policy The parsed policy.json.
 * @param {string} repoRoot The repository root on disk.
 * @returns {object} A copy of the policy whose styleEnrolled holds the found files too.
 */
export function WithAutoEnrolled(policy, repoRoot)
{
    const rule = policy.autoEnroll;
    const patterns = rule.patterns.map(pattern => new RegExp(pattern));
    const skipped = new Set([
        ...policy.styleEnrolled,
        ...policy.formatProtected,
        ...rule.exceptFiles,
    ]);
    const found = rule.folders
        .flatMap(folder =>
            filesUnder(
                repoRoot,
                folder,
                rule.pathSeparator,
            )
        )
        .filter(path => patterns.some(pattern => pattern.test(path)) && !skipped.has(path))
        .sort();
    return {
        ...policy,
        styleEnrolled: [
            ...policy.styleEnrolled,
            ...found,
        ],
    };
}
