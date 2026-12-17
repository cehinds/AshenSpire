// Commits, branch naming, pushing, the pull request and its changelog receipt.
import {
    mkdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import {
    FormatText,
    OWNER_TEXT,
    OWNER_TOOLS,
} from './ownerConfig.mjs';
import { ChangedPaths } from './ownerGit.mjs';
import { IsNeverCommitPath } from './ownerPaths.mjs';
import {
    RunGit,
    RunGitHub,
    RunNode,
} from './ownerProcess.mjs';
import {
    BranchNameFor,
    CommitMessage,
    PullRequestBody,
    ReceiptLine,
} from './shipText.mjs';

const PULL_NUMBER_PATTERN = /\/pull\/(\d+)/;
const TEXT_ENCODING = 'utf8';
const FIRST_SUFFIX = 2;
const GIT = OWNER_TOOLS.git;
const CHANGELOG = OWNER_TOOLS.changelog;

function branchExists(name)
{
    const onRemote = RunGit([
        'ls-remote',
        '--heads',
        GIT.remote,
        name,
    ]);
    const onLocal = RunGit([
        'branch',
        '--list',
        name,
    ]);
    return Boolean(onRemote || onLocal);
}

function boxStamp(worktree)
{
    const boxPath = join(worktree, CHANGELOG.buildOrdinalFile);
    const box = JSON.parse(readFileSync(boxPath, TEXT_ENCODING));
    return `${box.release}.${box.ordinal}`;
}

function createArgs(pull)
{
    return [
        'pr',
        'create',
        '--base',
        GIT.baseBranch,
        '--head',
        pull.branch,
        '--title',
        pull.title,
        '--body',
        PullRequestBody(pull.described, pull.checkLines),
    ];
}

function pullNotOpened(branch, error)
{
    const message = FormatText(OWNER_TEXT.ship.pullNotOpened, {
        branch,
        base: GIT.baseBranch,
        error: error.message,
    });
    return new Error(message);
}

function fragmentPath(pullNumber)
{
    return FormatText(CHANGELOG.fragmentPath, {
        dir: CHANGELOG.fragmentDir,
        pull: pullNumber,
        extension: CHANGELOG.fragmentExtension,
    });
}

function addReceiptFragment(worktree, receipt)
{
    const line = ReceiptLine({
        ...receipt,
        stamp: boxStamp(worktree),
    });
    const path = fragmentPath(receipt.pullNumber);
    mkdirSync(join(worktree, CHANGELOG.fragmentDir), { recursive: true });
    writeFileSync(join(worktree, path), line + CHANGELOG.newline);
    return path;
}

/** Stages `paths` and commits them with { subject, lines }. */
export function Commit(
    worktree,
    paths,
    message,
)
{
    const addArgs = [
        'add',
        '--',
        ...paths,
    ];
    const commitArgs = [
        'commit',
        '--quiet',
        '-m',
        CommitMessage(message.subject, message.lines),
    ];
    RunGit(addArgs, { cwd: worktree });
    RunGit(commitArgs, { cwd: worktree });
}

/** Every changed path in the worktree that may be committed (never built HTML or the box). */
export function GeneratedPaths(worktree)
{
    return ChangedPaths(worktree)
        .map((file) => file.path)
        .filter((path) => !IsNeverCommitPath(path));
}

/** The first free branch name for a title: Name, Name2, Name3... */
export function UniqueBranchName(title)
{
    const baseName = BranchNameFor(title);
    let candidate = baseName;
    for (let suffix = FIRST_SUFFIX; branchExists(candidate); suffix++)
    {
        candidate = `${baseName}${suffix}`;
    }
    return candidate;
}

/** Opens the pull request into dev and returns { url, pullNumber }. */
export function OpenPullRequest(worktree, pull)
{
    try
    {
        const url = RunGitHub(createArgs(pull), { cwd: worktree });
        const match = PULL_NUMBER_PATTERN.exec(url);
        return {
            url,
            pullNumber: Number(match?.[1]),
        };
    }
    catch (error)
    {
        throw pullNotOpened(pull.branch, error);
    }
}

/** Adds the pull request's receipt fragment, checks it, then commits it. */
export function WriteReceipt(worktree, receipt)
{
    const path = addReceiptFragment(worktree, receipt);
    const check = RunNode(CHANGELOG.checkArgs, worktree);
    if (!check.ok)
    {
        const message = FormatText(OWNER_TEXT.ship.changelogFailed, {
            output: check.output,
        });
        throw new Error(message);
    }
    Commit(worktree, [path], {
        subject: OWNER_TEXT.commits.receipt,
        lines: [],
    });
}
