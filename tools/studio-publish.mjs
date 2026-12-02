// Publishes saved Score Studio changes as a chore/StudioPublish-* pull request into dev.
// Runs git and gh with explicit spawn argument arrays (never a shell) and refuses unrelated files.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PUBLISH_CONFIG = JSON.parse(
    readFileSync(new URL('./score-studio/studio/publish.json', import.meta.url), 'utf8'),
);
const PR_URL_PATTERN = /https:\/\/github\.com\/[^\s]+\/pull\/\d+/;
const LINE_SPLIT = /\r?\n/;
const RENAME_ARROW = ' -> ';
const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;

function httpError(statusCode, message, extra = {})
{
    const error = new Error(message);
    error.statusCode = statusCode;
    Object.assign(error, extra);
    return error;
}

function defaultRun(cwd, command, args)
{
    const result = spawnSync(command, args, {
        cwd,
        encoding: 'utf8',
        shell: false,
    });
    if (result.error)
    {
        throw httpError(500, `${command} failed: ${result.error.message}`);
    }
    if (result.status !== 0)
    {
        const detail = (result.stderr || result.stdout || '').trim() || `exit ${result.status}`;
        throw httpError(500, `${command} ${args[0] || ''} failed: ${detail}`);
    }
    return result.stdout || '';
}

function unquoteGitPath(rawPath)
{
    const trimmed = rawPath.trim();
    if (trimmed.startsWith('"') && trimmed.endsWith('"'))
    {
        try
        {
            return JSON.parse(trimmed);
        }
        catch
        {
            return trimmed.slice(1, -1);
        }
    }
    return trimmed;
}

/** Parses `git status --porcelain` lines into `{ status, path }` records. */
export function ParsePorcelain(output)
{
    const entries = [];
    for (const line of String(output || '').split(LINE_SPLIT))
    {
        if (line.length < 4)
        {
            continue;
        }
        const status = line.slice(0, 2);
        const rawPath = line.slice(3);
        const arrowAt = rawPath.indexOf(RENAME_ARROW);
        const path = unquoteGitPath(arrowAt >= 0 ? rawPath.slice(arrowAt + RENAME_ARROW.length) : rawPath);
        if (path)
        {
            entries.push({
                status,
                path: path.replace(/\\/g, '/'),
            });
        }
    }
    return entries;
}

function isSafeRepoPath(path)
{
    if (!path || path.startsWith('/') || /^[A-Za-z]:/.test(path))
    {
        return false;
    }
    const parts = path.split('/');
    return !parts.some(part => part === '..' || part === '.');
}

function matchAllowedRule(path, config)
{
    if (!isSafeRepoPath(path))
    {
        return null;
    }
    return (config.allowedPrefixes || []).find(entry => path.startsWith(entry.prefix)) || null;
}

/** Splits dirty repo entries into allowed Studio save targets and unrelated dirty paths. */
export function ClassifyPublishFiles(entries, config = PUBLISH_CONFIG)
{
    const allowed = [];
    const unrelated = [];
    const grouped = {};
    for (const entry of entries)
    {
        const path = typeof entry === 'string' ? entry : entry.path;
        const rule = matchAllowedRule(path, config);
        if (!rule)
        {
            unrelated.push(path);
            continue;
        }
        allowed.push(path);
        (grouped[rule.group] ||= []).push(path);
    }
    return {
        allowed,
        unrelated,
        grouped,
    };
}

function padTwo(value)
{
    return String(value).padStart(2, '0');
}

/** Builds a branch name like `chore/StudioPublish-20261201-1430`. */
export function PublishBranchName(now = new Date(), prefix = PUBLISH_CONFIG.branchPrefix)
{
    const year = now.getUTCFullYear();
    const month = padTwo(now.getUTCMonth() + 1);
    const day = padTwo(now.getUTCDate());
    const hour = padTwo(now.getUTCHours());
    const minute = padTwo(now.getUTCMinutes());
    return `${prefix}${year}${month}${day}-${hour}${minute}`;
}

/** Builds the PR body listing published files and the Studio version. */
export function BuildPublishPrBody({ files, studioVersion })
{
    const versionLine = studioVersion
        ? `Published from Score Studio (${studioVersion}).`
        : 'Published from Score Studio.';
    const list = files.map(file => `- \`${file}\``).join('\n');
    return `${versionLine}\n\n## Changed files\n\n${list}\n\n`
        + 'Review and receipt rules apply before merging to `dev`. Promotion to `test` happens through `review`.';
}

/** Returns the ordered git/gh spawn commands (no shell) to open a PR into baseBranch. */
export function BuildPublishCommands({
    branch,
    files,
    title,
    body,
    baseBranch = PUBLISH_CONFIG.baseBranch,
})
{
    return [
        {
            command: 'git',
            args: [
                'switch',
                '-c',
                branch,
            ],
        },
        {
            command: 'git',
            args: [
                'add',
                '--',
                ...files,
            ],
        },
        {
            command: 'git',
            args: [
                'commit',
                '-m',
                title,
            ],
        },
        {
            command: 'git',
            args: [
                'push',
                '-u',
                'origin',
                branch,
            ],
        },
        {
            command: 'gh',
            args: [
                'pr',
                'create',
                '--base',
                baseBranch,
                '--head',
                branch,
                '--title',
                title,
                '--body',
                body,
            ],
        },
    ];
}

/** Previews which Studio files are dirty and whether any unrelated dirty files block publish. */
export function GetPublishPreview(root, { run = defaultRun, config = PUBLISH_CONFIG } = {})
{
    const statusOut = run(root, 'git', [
        'status',
        '--porcelain',
    ]);
    const classified = ClassifyPublishFiles(ParsePorcelain(statusOut), config);
    return {
        files: classified.allowed,
        unrelated: classified.unrelated,
        grouped: classified.grouped,
        baseBranch: config.baseBranch,
        allowedTargets: config.allowedTargets,
    };
}

/** Creates a chore/StudioPublish-* branch, commits only Studio files, pushes, and opens a PR. */
export function RunStudioPublish(
    root,
    {
        target = PUBLISH_CONFIG.baseBranch,
        title = '',
        studioVersion = '',
    } = {},
    {
        run = defaultRun,
        config = PUBLISH_CONFIG,
        now = new Date(),
    } = {},
)
{
    if (!config.allowedTargets.includes(target))
    {
        throw httpError(HTTP_BAD_REQUEST, `Publish target must be one of: ${config.allowedTargets.join(', ')}.`);
    }
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle)
    {
        throw httpError(HTTP_BAD_REQUEST, 'Enter a pull request title before publishing.');
    }
    if (cleanTitle.length > config.maxTitleLength)
    {
        throw httpError(HTTP_BAD_REQUEST, `Pull request title exceeds ${config.maxTitleLength} characters.`);
    }
    const preview = GetPublishPreview(root, { run, config });
    if (preview.unrelated.length)
    {
        throw httpError(
            HTTP_CONFLICT,
            `Unrelated dirty files block publish: ${preview.unrelated.join(', ')}`,
            { unrelated: preview.unrelated },
        );
    }
    if (!preview.files.length)
    {
        throw httpError(HTTP_BAD_REQUEST, 'No saved Score Studio changes to publish.');
    }
    const branch = PublishBranchName(now, config.branchPrefix);
    const body = BuildPublishPrBody({
        files: preview.files,
        studioVersion,
    });
    const commands = BuildPublishCommands({
        branch,
        files: preview.files,
        title: cleanTitle,
        body,
        baseBranch: target,
    });
    let lastOutput = '';
    for (const step of commands)
    {
        lastOutput = run(root, step.command, step.args);
    }
    const prMatch = PR_URL_PATTERN.exec(lastOutput);
    return {
        pr: prMatch ? prMatch[0] : lastOutput.trim(),
        branch,
        target,
        files: preview.files,
    };
}

export const StudioPublishEndpoints = Object.freeze([
    PUBLISH_CONFIG.endpoints.primary,
    PUBLISH_CONFIG.endpoints.studioAlias,
]);
