// Merges worker branches into the checked-out branch the way the integrator does by hand: merge
// each with --no-ff, settle registry conflicts, refresh the literal counts, run the full tests and
// the mockup check, commit, and push with --push. Stops on any other conflict or a failure.
// Usage: node tools/workspace-dev/ws-merge.mjs [--push <target branch>] <worker branch>…
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
    RepoRoot,
    Run,
    Settings,
    Succeeded,
} from './shared.mjs';
import { RegisterWorkspaceFiles } from './ws-register.mjs';
import { RunWorkspaceTests } from './ws-test.mjs';

const GIT = 'git';
const PUSH_FLAG = '--push';
const FAIL_EXIT = 1;
const CONFLICT_BLOCK = /<<<<<<< [^\n]*\n([\s\S]*?)=======\n([\s\S]*?)>>>>>>> [^\n]*\n/g;
const CHECK_TOOL = 'tools/workspace-dev/ws-check.mjs';
const REGISTER_MESSAGE = 'Refresh the literal counts after merging worker branches';
const { unionFiles, regenerateFiles, jsonExtension, remote } = Settings.merge;

function unionOf(text)
{
    return text.replace(CONFLICT_BLOCK, (_block, ours, theirs) =>
    {
        const ourLines = ours.split('\n').filter((line) => line !== '');
        const isNew = (line) => line !== '' && !ourLines.includes(line);
        const theirLines = theirs.split('\n').filter(isNew);
        return `${[...ourLines, ...theirLines].join('\n')}\n`;
    });
}

function settleUnion(file)
{
    const full = path.join(RepoRoot, file);
    const merged = unionOf(readFileSync(full, 'utf8'));
    if (file.endsWith(jsonExtension))
    {
        JSON.parse(merged);
    }
    writeFileSync(full, merged);
}

async function conflictedFiles()
{
    const result = await Run(GIT, ['diff', '--name-only', '--diff-filter=U']);
    return result.output.split(/\r?\n/).filter(Boolean);
}

async function settleConflicts(branch)
{
    const conflicts = await conflictedFiles();
    const settleable = new Set([...unionFiles, ...regenerateFiles]);
    const unknown = conflicts.filter((file) => !settleable.has(file));
    if (unknown.length)
    {
        console.log(`${branch}: conflicts need a person: ${unknown.join(', ')}`);
        await Run(GIT, ['merge', '--abort']);
        return false;
    }
    for (const file of conflicts)
    {
        if (regenerateFiles.includes(file))
        {
            await Run(GIT, ['checkout', '--ours', '--', file]);
            continue;
        }
        settleUnion(file);
    }
    await Run(GIT, ['add', ...conflicts]);
    return Succeeded(await Run(GIT, ['commit', '--no-edit']));
}

async function mergeBranch(branch)
{
    await Run(GIT, ['fetch', '--quiet', remote, branch]);
    const merge = await Run(GIT, ['merge', '--no-ff', '--no-edit', `${remote}/${branch}`]);
    if (Succeeded(merge))
    {
        console.log(`${branch}: merged`);
        return true;
    }
    const settled = await settleConflicts(branch);
    console.log(`${branch}: ${settled ? 'merged, registry conflicts settled' : 'NOT merged'}`);
    return settled;
}

async function commitRegistration()
{
    const status = await Run(GIT, ['status', '--porcelain', '--', ...regenerateFiles]);
    if (!status.output.trim())
    {
        return;
    }
    await Run(GIT, ['add', '--', ...regenerateFiles]);
    await Run(GIT, ['commit', '--quiet', '-m', REGISTER_MESSAGE]);
}

function parseArgs(args)
{
    const pushAt = args.indexOf(PUSH_FLAG);
    const target = pushAt < 0
        ? null
        : args[pushAt + 1];
    const isTarget = (at) => pushAt >= 0 && at === pushAt + 1;
    const branches = args.filter((arg, at) => arg !== PUSH_FLAG && !isTarget(at));
    return {
        target,
        branches,
    };
}

async function main()
{
    const { target, branches } = parseArgs(process.argv.slice(2));
    for (const branch of branches)
    {
        if (!(await mergeBranch(branch)))
        {
            process.exitCode = FAIL_EXIT;
            return;
        }
    }
    await RegisterWorkspaceFiles();
    await commitRegistration();
    const tests = await RunWorkspaceTests({ full: true });
    tests.summary.forEach((line) => console.log(`tests: ${line}`));
    tests.unexpected.forEach((name) => console.log(`tests: FAIL ${name}`));
    if (!tests.ok)
    {
        process.exitCode = FAIL_EXIT;
        return;
    }
    const check = await Run(process.execPath, [CHECK_TOOL]);
    if (!Succeeded(check))
    {
        console.log(check.output);
        process.exitCode = FAIL_EXIT;
        return;
    }
    console.log('ws:check OK');
    if (target)
    {
        const push = await Run(GIT, ['push', '--quiet', remote, `HEAD:refs/heads/${target}`]);
        console.log(Succeeded(push) ? `pushed to ${target}` : `push FAILED: ${push.output}`);
    }
    console.log('ws:merge OK');
}

await main();
