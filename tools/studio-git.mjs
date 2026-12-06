// Score Studio's git helpers: list, switch and create branches, fetch.
// git runs through execFile with an argument array, never a shell string.
import { execFile } from 'node:child_process';
import { LoadDeployConfig } from './deploy-lists-io.mjs';

const GIT_COMMAND = 'git';
const LINE_BREAK = /\r?\n/;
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

export function RunGit(root, args)
{
    return new Promise((done) =>
    {
        const options = {
            cwd: root,
            maxBuffer: MAX_OUTPUT_BYTES,
            timeout: GIT_TIMEOUT_MS,
        };
        execFile(GIT_COMMAND, args, options, (error, stdout, stderr) =>
        {
            const detail = String(stderr || stdout || error?.message || '').trim();
            done(error
                ? { ok: false, error: detail }
                : { ok: true, output: String(stdout).trim() });
        });
    });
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
        current: current.output,
        branches: listed.output.split(LINE_BREAK).filter(Boolean),
    };
}

/** The checked-out branch; { ok, output } with an empty output when HEAD is detached. */
export function CurrentBranchName(root)
{
    return RunGit(root, CURRENT_BRANCH_ARGS);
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
    return runNamedBranchCommand(
        root,
        name,
        [
            'switch',
            '-c',
        ],
        config,
    );
}

export function FetchRemote(root, config = LoadDeployConfig())
{
    return RunGit(root, [
        'fetch',
        '--prune',
        config.gitRemote,
    ]);
}
