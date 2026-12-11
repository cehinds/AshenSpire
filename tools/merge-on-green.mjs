#!/usr/bin/env node
// tools/merge-on-green.mjs — MERGES A LABELLED PULL REQUEST INTO DEV ONCE ITS FAST CHECKS PASS.
//
// Run by .github/workflows/merge-on-green.yml. Lists the open pull requests into dev that carry
// the merge-on-green label and merges each one whose head commit has every required check run
// passed, with a merge commit pinned to that head. A conflicting head gets one comment.
// Lists, names, gh arguments and words live in .github/merge-on-green.json.
//
// Usage
//   node tools/merge-on-green.mjs             decide and act on every labelled pull request
//   node tools/merge-on-green.mjs --dry-run   decide and print, merge and comment nothing
//
// Exit 0 when every merge it tried succeeded (or there was nothing to do), 1 when one failed.

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import CONFIG from '../.github/merge-on-green.json' with { type: 'json' };

export const MergeOnGreenConfig = CONFIG;

const PLACEHOLDER = /\{(\w+)\}/g;
const LINE_BREAK = /\r?\n/;

// A config text with each {name} replaced by values[name]; unknown names stay as written.
export function FillText(template, values)
{
    return template.replace(PLACEHOLDER, (placeholder, key) =>
    {
        return key in values
            ? String(values[key])
            : placeholder;
    });
}

function verdict(word, reasonTemplate, values = {})
{
    return {
        verdict: word,
        reason: FillText(reasonTemplate, values),
    };
}

function hasLabel(pullRequest, label)
{
    const labels = pullRequest.labels ?? [];
    return labels.some(entry => entry.name === label);
}

function isEligibleBranch(branchName, prefixes)
{
    const lowerBranch = String(branchName ?? '').toLowerCase();
    return prefixes.some(prefix => lowerBranch.startsWith(prefix.toLowerCase()));
}

function isConflicting(pullRequest, config)
{
    const conflictingMergeable = config.conflictStates.includes(pullRequest.mergeable);
    const dirtyMergeState = config.conflictMergeStates.includes(pullRequest.mergeStateStatus);
    return conflictingMergeable || dirtyMergeState;
}

// One required check's state: the reason key it fails on, or null when every run of it passed.
function checkProblem(checkName, checkRuns, config)
{
    const runs = checkRuns.filter(run => run.name === checkName);
    if (runs.length === 0)
    {
        return config.reasons.missing;
    }

    const failed = runs.some(run =>
    {
        const completed = run.status === config.completedStatus;
        return completed && !config.passingConclusions.includes(run.conclusion);
    });
    if (failed)
    {
        return config.reasons.failed;
    }

    const pending = runs.some(run => run.status !== config.completedStatus);
    return pending
        ? config.reasons.pending
        : null;
}

// The verdict the required checks give: failed before waiting, null when all passed.
function checksVerdict(checkRuns, config)
{
    const problems = config.requiredChecks
        .map(check => ({
            check,
            reason: checkProblem(check, checkRuns, config),
        }))
        .filter(problem => problem.reason !== null);
    if (problems.length === 0)
    {
        return null;
    }

    const failedProblem = problems.find(problem => problem.reason === config.reasons.failed);
    return failedProblem
        ? verdict(config.verdicts.failed, failedProblem.reason, failedProblem)
        : verdict(config.verdicts.wait, problems[0].reason, problems[0]);
}

// The skip verdict for a pull request the bot must leave alone, or null when it is in scope.
function scopeVerdict(pullRequest, config)
{
    const skip = config.verdicts.skip;
    if (!hasLabel(pullRequest, config.label))
    {
        return verdict(skip, config.reasons.noLabel);
    }
    if (pullRequest.baseRefName !== config.baseBranch)
    {
        return verdict(skip, config.reasons.wrongBase);
    }
    if (!isEligibleBranch(pullRequest.headRefName, config.branchPrefixes))
    {
        return verdict(skip, config.reasons.wrongBranch);
    }
    return pullRequest.isDraft
        ? verdict(skip, config.reasons.draft)
        : null;
}

/**
 * Decides what the merge bot does with one pull request.
 * @param {object} pullRequest The gh pr list fields for the pull request.
 * @param {object[]} checkRuns The check runs on its head commit: name, status, conclusion.
 * @param {object} config The merge bot config.
 * @returns {{verdict: string, reason: string}} The verdict word and why.
 */
export function DecidePullRequest(pullRequest, checkRuns, config = CONFIG)
{
    const outOfScope = scopeVerdict(pullRequest, config);
    if (outOfScope)
    {
        return outOfScope;
    }
    if (isConflicting(pullRequest, config))
    {
        return verdict(config.verdicts.conflict, config.reasons.conflict);
    }

    const checksProblem = checksVerdict(checkRuns, config);
    if (checksProblem)
    {
        return checksProblem;
    }
    if (pullRequest.mergeable !== config.mergeableState)
    {
        return verdict(config.verdicts.wait, config.reasons.unknownMergeable);
    }
    return verdict(config.verdicts.merge, config.reasons.green);
}

function runGh(argumentTemplates, values, token)
{
    const ghArguments = argumentTemplates.map(template => FillText(template, values));
    return execFileSync(CONFIG.gh.command, ghArguments, {
        encoding: CONFIG.gh.encoding,
        env: {
            ...process.env,
            [CONFIG.environment.ghToken]: token,
        },
    });
}

function parseJsonLines(output)
{
    return output
        .split(LINE_BREAK)
        .filter(line => line.trim())
        .flatMap(line => JSON.parse(line));
}

function log(template, values = {})
{
    console.log(FillText(template, values));
}

function postConflictComment(context, pullRequest)
{
    const values = {
        repo: context.repo,
        number: pullRequest.number,
        sha: pullRequest.headRefOid,
    };
    const marker = FillText(CONFIG.messages.conflictMarker, values);
    const bodies = JSON.parse(runGh(CONFIG.gh.comments, values, context.readToken));
    if (bodies.some(body => body.includes(marker)))
    {
        log(CONFIG.messages.alreadyCommented, values);
        return;
    }

    const body = FillText(CONFIG.messages.conflictComment, { marker });
    runGh(CONFIG.gh.comment, { ...values, body }, context.readToken);
    log(CONFIG.messages.commented, values);
}

function mergePullRequest(context, pullRequest)
{
    const values = {
        repo: context.repo,
        number: pullRequest.number,
        sha: pullRequest.headRefOid,
    };
    try
    {
        runGh(CONFIG.gh.merge, values, context.mergeToken);
        log(CONFIG.messages.merged, values);
    }
    catch (error)
    {
        log(CONFIG.messages.mergeFailed, { ...values, error: error.message });
        process.exitCode = CONFIG.exit.mergeFailed;
    }
}

function actOn(context, pullRequest, decision)
{
    const values = {
        number: pullRequest.number,
        ...decision,
    };
    log(CONFIG.messages.decision, values);
    if (context.dryRun)
    {
        log(CONFIG.messages.dryRun, values);
        return;
    }
    if (decision.verdict === CONFIG.verdicts.merge)
    {
        mergePullRequest(context, pullRequest);
    }
    if (decision.verdict === CONFIG.verdicts.conflict)
    {
        postConflictComment(context, pullRequest);
    }
}

function sleep(milliseconds)
{
    const buffer = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
    Atomics.wait(new Int32Array(buffer), 0, 0, milliseconds);
}

function isMergeabilityKnown(pullRequest)
{
    const mergeable = pullRequest.mergeable;
    return mergeable === CONFIG.mergeableState || CONFIG.conflictStates.includes(mergeable);
}

// GitHub answers UNKNOWN until it has tried the merge, so ask again a few times.
function settleMergeability(context, pullRequest)
{
    const values = {
        repo: context.repo,
        number: pullRequest.number,
    };
    let settled = pullRequest;
    for (let attempt = 0; attempt < CONFIG.mergeableRefresh.attempts; attempt += 1)
    {
        if (isMergeabilityKnown(settled))
        {
            return settled;
        }
        sleep(CONFIG.mergeableRefresh.delayMilliseconds);
        const fresh = JSON.parse(runGh(CONFIG.gh.mergeability, values, context.readToken));
        settled = {
            ...settled,
            ...fresh,
        };
    }
    return settled;
}

function handlePullRequest(context, pullRequest)
{
    const values = {
        repo: context.repo,
        sha: pullRequest.headRefOid,
    };
    const checkRuns = parseJsonLines(runGh(CONFIG.gh.checkRuns, values, context.readToken));
    const firstDecision = DecidePullRequest(pullRequest, checkRuns);
    const needsMergeability = firstDecision.reason === CONFIG.reasons.unknownMergeable;
    const settled = needsMergeability
        ? settleMergeability(context, pullRequest)
        : pullRequest;
    actOn(context, settled, DecidePullRequest(settled, checkRuns));
}

function readContext(argv, environment)
{
    const names = CONFIG.environment;
    const mergeToken = environment[names.mergeToken];
    return {
        mergeToken,
        readToken: environment[names.readToken] || mergeToken,
        repo: environment[names.repository],
        dryRun: argv.slice(CONFIG.flags.firstArgument).includes(CONFIG.flags.dryRun),
    };
}

function main()
{
    const context = readContext(process.argv, process.env);
    if (!context.mergeToken)
    {
        log(CONFIG.messages.noToken);
        return;
    }

    const listValues = {
        repo: context.repo,
        base: CONFIG.baseBranch,
        label: CONFIG.label,
    };
    const pullRequests = JSON.parse(runGh(CONFIG.gh.list, listValues, context.readToken));
    if (pullRequests.length === 0)
    {
        log(CONFIG.messages.noPullRequests);
    }
    pullRequests.forEach(pullRequest => handlePullRequest(context, pullRequest));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    main();
}
