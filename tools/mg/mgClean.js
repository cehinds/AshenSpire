// tools/mg/mgClean.js - list session cleanup and apply only the safe classes.
import { execFileSync } from 'node:child_process';
import { lstatSync, rmSync, statSync } from 'node:fs';
import { matchesGlob, relative, resolve } from 'node:path';
import config from './mgConfig.json' with { type: 'json' };
import { GitExitsClean } from './mgDone.js';
import { FillMessage } from './mgQueue.js';

function gitText(args, folder)
{
    return execFileSync(
        config.gitCommand,
        args,
        {
            cwd: folder,
            encoding: config.encoding,
            maxBuffer: config.gitMaxBuffer,
            stdio: config.gitCaptureStdio,
        },
    );
}

function gitLines(args, folder)
{
    return gitText(args, folder)
        .split(config.lineBreak)
        .map((line) =>
        {
            return line.trim();
        })
        .filter((line) =>
        {
            return line.length > 0;
        });
}

function gitPaths(args, folder)
{
    return gitText(args, folder)
        .split(config.pathSeparatorNul)
        .filter((filePath) =>
        {
            return filePath.length > 0;
        });
}

function regularFileModifiedMs(filePath)
{
    try
    {
        const stats = lstatSync(filePath);
        return stats.isFile()
            ? stats.mtimeMs
            : null;
    }
    catch
    {
        return null;
    }
}

function isOldEnough(
    modifiedMs,
    now,
    limitMs,
)
{
    return limitMs === 0 || now - modifiedMs >= limitMs;
}

function listScratch(root, now)
{
    return gitPaths(config.gitIgnoredArgs, root).flatMap((filePath) =>
    {
        const entry = config.scratch.find((candidate) =>
        {
            return matchesGlob(filePath, candidate.glob);
        });
        if (!entry)
        {
            return [];
        }
        const modifiedMs = regularFileModifiedMs(resolve(root, filePath));
        const limitMs = entry.maxAgeDays * config.msPerDay;
        const isDue = modifiedMs !== null && isOldEnough(
            modifiedMs,
            now,
            limitMs,
        );
        return isDue
            ? [
                {
                    path: filePath,
                    glob: entry.glob,
                },
            ]
            : [];
    });
}

function parseWorktrees(lines)
{
    const entries = [];
    lines.forEach((line) =>
    {
        if (line.startsWith(config.porcelain.worktree))
        {
            entries.push({
                path: line.slice(config.porcelain.worktree.length),
                branch: null,
            });
            return;
        }
        if (line.startsWith(config.porcelain.branch))
        {
            const branchRef = line.slice(config.porcelain.branch.length);
            entries.at(-1).branch = branchRef.replace(
                config.porcelain.headsPrefix,
                config.emptyText,
            );
        }
    });
    return entries;
}

function isSameFolder(first, second)
{
    return relative(resolve(first), resolve(second)) === config.emptyText;
}

function isIdleLongEnough(worktreePath, settings)
{
    const indexPath = gitText(config.gitIndexPathArgs, worktreePath).trim();
    const modifiedMs = statSync(resolve(worktreePath, indexPath)).mtimeMs;
    return isOldEnough(
        modifiedMs,
        settings.now,
        settings.minWorktreeAgeHours * config.msPerHour,
    );
}

function isRemovable(
    entry,
    root,
    settings,
)
{
    try
    {
        const isClean = gitText(config.gitStatusArgs, entry.path).trim() === config.emptyText;
        const isMerged = GitExitsClean(
            [
                ...config.gitIsAncestorArgs,
                entry.branch,
                settings.baseRef,
            ],
            root,
        );
        return isClean && isMerged && isIdleLongEnough(entry.path, settings);
    }
    catch
    {
        return false;
    }
}

function listWorktrees(root, settings)
{
    return parseWorktrees(gitLines(config.gitWorktreeListArgs, root))
        .slice(1)
        .filter((entry) =>
        {
            const isProtected = config.protectedBranches.includes(entry.branch);
            return entry.branch !== null && !isProtected && !isSameFolder(entry.path, root);
        })
        .filter((entry) =>
        {
            return isRemovable(
                entry,
                root,
                settings,
            );
        });
}

function listUnknownUntracked(root)
{
    return gitPaths(config.gitOthersArgs, root);
}

function failureOf(command, reason)
{
    return FillMessage(
        config.message.cleanFailure,
        {
            [config.token.command]: command,
            [config.token.reason]: reason,
        },
    );
}

function tryGit(
    args,
    root,
    failures,
)
{
    try
    {
        gitText(args, root);
        return true;
    }
    catch (error)
    {
        const detail = String(error.stderr ?? config.emptyText).trim();
        failures.push(failureOf(
            args.join(config.wordSeparator),
            detail || error.message,
        ));
        return false;
    }
}

function isRegularFile(filePath)
{
    return regularFileModifiedMs(filePath) !== null;
}

function isSafeScratch(
    root,
    filePath,
    untracked,
)
{
    return !untracked.has(filePath)
        && isRegularFile(resolve(root, filePath))
        && GitExitsClean(
            [
                ...config.gitCheckIgnoreArgs,
                filePath,
            ],
            root,
        );
}

function removeScratch(
    root,
    item,
    untracked,
    result,
)
{
    if (
        !isSafeScratch(
            root,
            item.path,
            untracked,
        )
    )
    {
        return;
    }
    try
    {
        rmSync(resolve(root, item.path));
        result.removedFiles.push(item.path);
    }
    catch (error)
    {
        result.failures.push(failureOf(item.path, error.message));
    }
}

function removeWorktree(
    root,
    item,
    result,
)
{
    const removeArgs = [
        ...config.gitWorktreeRemoveArgs,
        item.path,
    ];
    if (
        !tryGit(
            removeArgs,
            root,
            result.failures,
        )
    )
    {
        return;
    }
    result.removedWorktrees.push(item.path);
    const deleteArgs = [
        ...config.gitBranchDeleteArgs,
        item.branch,
    ];
    if (
        tryGit(
            deleteArgs,
            root,
            result.failures,
        )
    )
    {
        result.deletedBranches.push(item.branch);
    }
}

function itemText(item)
{
    if (item.path === undefined)
    {
        return FillMessage(config.message.cleanItem, { [config.token.path]: item });
    }
    if (item.branch === undefined)
    {
        return FillMessage(config.message.cleanItem, { [config.token.path]: item.path });
    }
    return FillMessage(
        config.message.cleanWorktreeItem,
        {
            [config.token.path]: item.path,
            [config.token.branch]: item.branch,
        },
    );
}

function sectionLines(
    label,
    items,
)
{
    const header = FillMessage(
        config.message.cleanHeader,
        {
            [config.token.label]: label,
            [config.token.count]: String(items.length),
        },
    );
    const shown = items.slice(0, config.cleanMaxItems).map(itemText);
    const hidden = items.length - shown.length;
    const more = hidden > 0
        ? [FillMessage(config.message.cleanMore, { [config.token.count]: String(hidden) })]
        : [];
    return [
        header,
        ...shown,
        ...more,
    ];
}

function sectionsOf(sections, data)
{
    return sections.flatMap((section) =>
    {
        return sectionLines(section.label, data[section.key]);
    });
}

/**
 * List what a session may clean up; nothing is changed.
 * @param {string} root Repo root folder.
 * @param {{baseRef?: string, minWorktreeAgeHours?: number, now?: number}} [options] Overrides.
 * @returns {{scratch: object[], worktrees: object[], unknownUntracked: string[]}} The classes.
 */
export function ListCleanup(root, options = {})
{
    const settings = {
        baseRef: config.cleanupBaseRef,
        minWorktreeAgeHours: config.minWorktreeAgeHours,
        now: Date.now(),
        ...options,
    };
    return {
        scratch: listScratch(root, settings.now),
        worktrees: listWorktrees(root, settings),
        unknownUntracked: listUnknownUntracked(root),
    };
}

/**
 * Delete listed scratch files, then remove listed worktrees and their merged branches.
 * @param {string} root Repo root folder.
 * @param {{scratch?: object[], worktrees?: object[]}} listing From ListCleanup.
 * @returns {object} The files, worktrees and branches removed, and the failures.
 */
export function ApplyCleanup(root, listing)
{
    const result = {
        removedFiles: [],
        removedWorktrees: [],
        deletedBranches: [],
        failures: [],
    };
    tryGit(
        config.gitWorktreePruneArgs,
        root,
        result.failures,
    );
    const untracked = new Set([
        ...(listing.unknownUntracked ?? []),
        ...listUnknownUntracked(root),
    ]);
    (listing.scratch ?? []).forEach((item) =>
    {
        removeScratch(
            root,
            item,
            untracked,
            result,
        );
    });
    (listing.worktrees ?? []).forEach((item) =>
    {
        removeWorktree(
            root,
            item,
            result,
        );
    });
    return result;
}

/**
 * Lines that show each cleanup class with its count and items.
 * @param {object} listing From ListCleanup.
 * @returns {string[]} Lines to print.
 */
export function FormatListing(listing)
{
    return sectionsOf(config.cleanupSections, listing);
}

/**
 * Lines that show what ApplyCleanup did.
 * @param {object} result From ApplyCleanup.
 * @returns {string[]} Lines to print.
 */
export function FormatResult(result)
{
    return sectionsOf(config.resultSections, result);
}
