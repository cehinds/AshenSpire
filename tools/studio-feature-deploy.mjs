// Score Studio's Deploy to a feature branch: commits the files Studio's Save wrote (only the
// Studio-owned paths publish.json lists) and pushes the current branch. It never opens a pull
// request and refuses the protected branches in deploy-lists.json. git runs through execFile.
import { LoadDeployConfig } from './deploy-lists-io.mjs';
import {
    CurrentBranchName,
    RunGit,
} from './studio-git.mjs';
import { ClassifyPublishFiles } from './studio-publish.mjs';

const NUL = '\0';
const PREFIX_JOIN = ', ';
const TOKEN_PATTERN = /\{(\w+)\}/g;
const CHANGED_FILES_ARGS = [
    'diff',
    '--name-only',
    '-z',
    'HEAD',
];
const NEW_FILES_ARGS = [
    'ls-files',
    '--others',
    '--exclude-standard',
    '-z',
];
const HEAD_ARGS = [
    'rev-parse',
    'HEAD',
];

function fill(template, tokens)
{
    return template.replace(TOKEN_PATTERN, (match, name) => tokens[name] ?? match);
}

function failure(error)
{
    return {
        ok: false,
        error,
    };
}

function nulList(output)
{
    return output.split(NUL).filter(Boolean);
}

async function ownedChanges(root)
{
    const changed = await RunGit(root, CHANGED_FILES_ARGS);
    const added = await RunGit(root, NEW_FILES_ARGS);
    if (!changed.ok || !added.ok)
    {
        return changed.ok
            ? added
            : changed;
    }
    const paths = [...nulList(changed.output), ...nulList(added.output)];
    return {
        ok: true,
        files: ClassifyPublishFiles(paths).allowed,
    };
}

async function commitFiles(root, files, message)
{
    const staged = await RunGit(root, [
        'add',
        '--',
        ...files,
    ]);
    if (!staged.ok)
    {
        return staged;
    }
    return RunGit(root, [
        'commit',
        '-m',
        message,
        '--',
        ...files,
    ]);
}

async function checkedOutBranch(root, settings)
{
    const current = await CurrentBranchName(root);
    if (!current.ok)
    {
        return current;
    }
    if (!current.output)
    {
        return failure(settings.messages.noBranch);
    }
    if (settings.protectedBranches.includes(current.output))
    {
        return failure(fill(settings.messages.protectedBranch, { branch: current.output }));
    }
    const allowed = settings.allowedPrefixes.some((prefix) => current.output.startsWith(prefix));
    if (!allowed)
    {
        return failure(fill(
            settings.messages.branchNotAllowed,
            {
                branch: current.output,
                prefixes: settings.allowedPrefixes.join(PREFIX_JOIN),
            },
        ));
    }
    return current;
}

async function pushCurrent(root, config, branch)
{
    const pushed = await RunGit(root, [
        'push',
        '-u',
        config.gitRemote,
        branch,
    ]);
    return pushed.ok
        ? RunGit(root, HEAD_ARGS)
        : pushed;
}

/** Commits Studio's saved files (when any) and pushes the current branch to the remote. */
export async function DeployToFeatureBranch(root, config = LoadDeployConfig())
{
    const settings = config.featureDeploy;
    const current = await checkedOutBranch(root, settings);
    if (!current.ok)
    {
        return current;
    }
    const changes = await ownedChanges(root);
    if (!changes.ok)
    {
        return changes;
    }
    const committed = changes.files.length > 0;
    const commit = committed
        ? await commitFiles(root, changes.files, settings.commitMessage)
        : { ok: true };
    if (!commit.ok)
    {
        return commit;
    }
    const head = await pushCurrent(root, config, current.output);
    return head.ok
        ? {
            ok: true,
            branch: current.output,
            commit: head.output,
            committed,
            files: changes.files,
        }
        : head;
}
