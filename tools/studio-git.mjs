// Score Studio's git helpers: status, diffs, branches, commit, push, PR creation and commit log.
// git and gh run through execFile with argument arrays, never a shell string.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { LoadDeployConfig } from './deploy-lists-io.mjs';

const GIT_COMMAND = 'git';
const GH_COMMAND = 'gh';
const LINE_BREAK = /\r?\n/;
const UNIT_SEP = '\x1f';
const MAX_OUTPUT_BYTES = 1 << 22;
const GIT_TIMEOUT_MS = 60000;
const BRANCH_LIST_ARGS = [
    'branch',
    '--format=%(refname:short)',
];
const CURRENT_BRANCH_ARGS = [
    'branch',
    '--show-current',
];
const STATUS_ARGS = [
    'status',
    '--porcelain=v1',
    '-uall',
];
const AHEAD_BEHIND_ARGS = [
    'rev-list',
    '--left-right',
    '--count',
    '@{u}...HEAD',
];
const HEAD_REV_ARGS = [
    'rev-parse',
    '--short',
    'HEAD',
];

function runCommand(command, root, args)
{
    return new Promise((done) =>
    {
        const options = {
            cwd: root,
            maxBuffer: MAX_OUTPUT_BYTES,
            timeout: GIT_TIMEOUT_MS,
        };
        execFile(command, args, options, (error, stdout, stderr) =>
        {
            const detail = String(stderr || stdout || error?.message || '').trim();
            done(error
                ? { ok: false, error: detail }
                : { ok: true, output: String(stdout).trimEnd() });
        });
    });
}

export function RunGit(root, args)
{
    return runCommand(GIT_COMMAND, root, args);
}

function branchNameProblem(name, config)
{
    const pattern = new RegExp(config.branchNamePattern);
    if (typeof name !== 'string' || !pattern.test(name) || name.includes('..'))
    {
        return `'${name}' is not a valid branch name`;
    }
    return null;
}

function safeRepoRelativePath(root, filePath)
{
    if (typeof filePath !== 'string' || !filePath.trim())
    {
        return null;
    }
    const clean = filePath.replace(/\\/g, '/').trim();
    if (clean.startsWith('/') || clean.split('/').includes('..'))
    {
        return null;
    }
    const abs = resolve(root, clean);
    const rel = relative(root, abs).replace(/\\/g, '/');
    if (!rel || rel.startsWith('..') || isAbsolute(rel))
    {
        return null;
    }
    return { rel, abs };
}

function parsePorcelainLine(line)
{
    if (!line || line.length < 4)
    {
        return null;
    }
    const indexStatus = line[0];
    const workStatus = line[1];
    let rawPath = line.slice(3);
    const renameIdx = rawPath.indexOf(' -> ');
    if (renameIdx !== -1)
    {
        rawPath = rawPath.slice(renameIdx + 4);
    }
    const path = rawPath.replace(/^"|"$/g, '');
    const code = `${indexStatus}${workStatus}`.trim() || '?';
    const staged = indexStatus !== ' ' && indexStatus !== '?';
    return { path, indexStatus, workStatus, code, staged };
}

export async function ListBranches(root)
{
    const listed = await RunGit(root, BRANCH_LIST_ARGS);
    const current = await RunGit(root, CURRENT_BRANCH_ARGS);
    if (!listed.ok || !current.ok)
    {
        return listed.ok ? current : listed;
    }
    return {
        ok: true,
        current: current.output.trim(),
        branches: listed.output.split(LINE_BREAK).filter(Boolean),
    };
}

/** The checked-out branch; { ok, output } with an empty output when HEAD is detached. */
export async function CurrentBranchName(root)
{
    const res = await RunGit(root, CURRENT_BRANCH_ARGS);
    return res.ok ? { ok: true, output: res.output.trim() } : res;
}

async function runNamedBranchCommand(root, name, gitArgs, config)
{
    const problem = branchNameProblem(name, config);
    if (problem)
    {
        return { ok: false, error: problem };
    }
    return RunGit(root, [...gitArgs, name]);
}

export function SwitchBranch(root, name, config = LoadDeployConfig())
{
    return runNamedBranchCommand(root, name, ['switch'], config);
}

export function CreateBranch(root, name, config = LoadDeployConfig())
{
    return runNamedBranchCommand(root, name, ['switch', '-c'], config);
}

export function FetchRemote(root, config = LoadDeployConfig())
{
    return RunGit(root, ['fetch', '--prune', config.gitRemote]);
}

/** Working tree status: branch name, ahead/behind counts and changed/untracked files. */
export async function GitStatus(root)
{
    const [status, current, counts] = await Promise.all([
        RunGit(root, STATUS_ARGS),
        CurrentBranchName(root),
        RunGit(root, AHEAD_BEHIND_ARGS),
    ]);
    if (!status.ok)
    {
        return status;
    }
    if (!current.ok)
    {
        return current;
    }
    const [behind = 0, ahead = 0] = counts.ok
        ? counts.output.trim().split(/\s+/).map((n) => Number(n) || 0)
        : [0, 0];
    const files = status.output
        .split(LINE_BREAK)
        .map(parsePorcelainLine)
        .filter(Boolean);
    return {
        ok: true,
        branch: current.output,
        ahead,
        behind,
        files,
    };
}

function formatUntrackedDiff(rel, abs, maxBytes)
{
    if (!existsSync(abs) || !statSync(abs).isFile())
    {
        return { diff: '', truncated: false };
    }
    const raw = readFileSync(abs, 'utf8');
    const truncated = raw.length > maxBytes;
    const body = truncated ? raw.slice(0, maxBytes) : raw;
    const lines = body.split(LINE_BREAK);
    const header = `--- /dev/null\n+++ b/${rel}\n@@ -0,0 +1,${lines.length} @@`;
    const added = lines.map((line) => `+${line}`).join('\n');
    return { diff: `${header}\n${added}`, truncated };
}

/** Unified diff of one file against HEAD (or synthetic `+` diff for untracked regular files). */
export async function GitFileDiff(root, filePath, config = LoadDeployConfig())
{
    const safe = safeRepoRelativePath(root, filePath);
    if (!safe)
    {
        return { ok: false, error: 'Invalid repository file path.' };
    }
    const maxBytes = config.gitPanel?.maxDiffBytes || 262144;
    const res = await RunGit(root, ['diff', 'HEAD', '--', safe.rel]);
    if (!res.ok)
    {
        return res;
    }
    if (res.output)
    {
        const truncated = res.output.length > maxBytes;
        return {
            ok: true,
            path: safe.rel,
            diff: truncated ? res.output.slice(0, maxBytes) : res.output,
            truncated,
        };
    }
    const untrackedCheck = await RunGit(
        root,
        ['ls-files', '--others', '--exclude-standard', '--', safe.rel],
    );
    if (!untrackedCheck.ok || !untrackedCheck.output.trim())
    {
        return { ok: true, path: safe.rel, diff: '', truncated: false };
    }
    const untracked = formatUntrackedDiff(safe.rel, safe.abs, maxBytes);
    return { ok: true, path: safe.rel, ...untracked };
}

async function ensureMutableBranch(root, config)
{
    const current = await CurrentBranchName(root);
    if (!current.ok)
    {
        return current;
    }
    const branch = current.output;
    if (!branch)
    {
        return { ok: false, error: config.featureDeploy.messages.noBranch };
    }
    if (config.featureDeploy.protectedBranches.includes(branch))
    {
        const msg = config.featureDeploy.messages.protectedBranch.replace('{branch}', branch);
        return { ok: false, error: msg };
    }
    return { ok: true, branch };
}

/** Stages selected files (or all changes) and creates a commit on a non-protected branch. */
export async function GitCommit(root, { message, files } = {}, config = LoadDeployConfig())
{
    const trimmed = String(message || '').trim();
    if (!trimmed)
    {
        return { ok: false, error: 'Enter a commit message first.' };
    }
    const branchCheck = await ensureMutableBranch(root, config);
    if (!branchCheck.ok)
    {
        return branchCheck;
    }
    if (Array.isArray(files) && files.length === 0)
    {
        return { ok: false, error: 'Select at least one file to commit.' };
    }
    const chosen = Array.isArray(files)
        ? files.map((file) => safeRepoRelativePath(root, file)?.rel).filter(Boolean)
        : null;
    if (Array.isArray(files) && chosen.length !== files.length)
    {
        return { ok: false, error: 'One or more selected file paths are invalid.' };
    }
    const stageArgs = chosen ? ['add', '--', ...chosen] : ['add', '-A'];
    const staged = await RunGit(root, stageArgs);
    if (!staged.ok)
    {
        return staged;
    }
    const commitArgs = chosen
        ? ['commit', '-m', trimmed, '--', ...chosen]
        : ['commit', '-m', trimmed];
    const committed = await RunGit(root, commitArgs);
    if (!committed.ok)
    {
        return committed;
    }
    const head = await RunGit(root, HEAD_REV_ARGS);
    return {
        ok: true,
        branch: branchCheck.branch,
        commit: head.ok ? head.output.trim() : '',
    };
}

/** Pushes the current non-protected branch to origin with upstream tracking. */
export async function GitPush(root, config = LoadDeployConfig())
{
    const branchCheck = await ensureMutableBranch(root, config);
    if (!branchCheck.ok)
    {
        return branchCheck;
    }
    const pushed = await RunGit(root, ['push', '-u', config.gitRemote, branchCheck.branch]);
    return pushed.ok
        ? { ok: true, branch: branchCheck.branch }
        : pushed;
}

/** Creates a GitHub pull request targeting an allowed base branch (`dev` or `review`). */
export async function GitCreatePr(root, { title, body, base } = {}, config = LoadDeployConfig())
{
    const branchCheck = await ensureMutableBranch(root, config);
    if (!branchCheck.ok)
    {
        return branchCheck;
    }
    const allowedBases = config.gitPanel?.allowedPrBases || ['dev', 'review'];
    const targetBase = String(base || config.gitPanel?.defaultPrBase || 'dev').trim();
    if (!allowedBases.includes(targetBase))
    {
        return {
            ok: false,
            error: `Pull requests may only target: ${allowedBases.join(', ')}.`,
        };
    }
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle)
    {
        return { ok: false, error: 'Enter a pull request title.' };
    }
    const cleanBody = String(body || cleanTitle).trim();
    const res = await runCommand(GH_COMMAND, root, [
        'pr',
        'create',
        '--base',
        targetBase,
        '--title',
        cleanTitle,
        '--body',
        cleanBody,
    ]);
    if (!res.ok)
    {
        return res;
    }
    return {
        ok: true,
        branch: branchCheck.branch,
        base: targetBase,
        url: res.output.trim(),
    };
}

/** Returns recent commits on the current branch for the Git History tab. */
export async function GitLog(root, config = LoadDeployConfig())
{
    const limit = config.gitPanel?.maxLogCount || 15;
    const res = await RunGit(root, [
        'log',
        '-n',
        String(limit),
        `--format=%h${UNIT_SEP}%s${UNIT_SEP}%ar${UNIT_SEP}%an`,
    ]);
    if (!res.ok)
    {
        return res;
    }
    const commits = res.output
        .split(LINE_BREAK)
        .filter(Boolean)
        .map((line) =>
        {
            const [hash, subject, relativeDate, author] = line.split(UNIT_SEP);
            return { hash, subject, relativeDate, author };
        });
    return { ok: true, commits };
}
