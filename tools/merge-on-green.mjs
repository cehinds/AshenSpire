#!/usr/bin/env node
// tools/merge-on-green.mjs — MERGES A LABELLED PULL REQUEST INTO DEV ONCE ITS FAST CHECKS PASS.
//
// Run by .github/workflows/merge-on-green.yml. Lists the open pull requests into dev that carry
// the merge-on-green label and merges each one whose head commit has every required check run
// passed, with a merge commit pinned to that head, then dispatches the dev push workflows
// (a GITHUB_TOKEN merge starts none). A conflicting head, or one that changes a workflow file,
// gets one comment. Lists, names, gh arguments and words live in .github/merge-on-green.json.
//
// Usage
//   node tools/merge-on-green.mjs             decide and act on every labelled pull request
//   node tools/merge-on-green.mjs --dry-run   decide and print the gh calls, run none
//
// gh reads its token from GH_TOKEN. Exit 0 when every merge and dispatch it tried succeeded (or
// there was nothing to do), 1 when one failed.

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

// The first changed file a person must merge, or null when the bot may merge every one.
function manualPath(pullRequest, config)
{
    const files = pullRequest.files ?? [];
    const prefixes = config.manualPathPrefixes.prefixes;
    const match = files.find(file => prefixes.some(prefix => file.path.startsWith(prefix)));
    return match
        ? match.path
        : null;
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
 * @param {object} pullRequest The gh pr list fields for the pull request, files included.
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

    const path = manualPath(pullRequest, config);
    if (path)
    {
        return verdict(config.verdicts.manual, config.reasons.manualPath, { path });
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

function fillArguments(templates, values)
{
    return templates.map(template => FillText(template, values));
}

function inputArguments(inputs, config)
{
    const entries = Object.entries(inputs ?? {});
    return entries.flatMap(([key, value]) =>
    {
        return fillArguments(config.gh.dispatchInput, { key, value });
    });
}

/**
 * The gh workflow run calls that stand in for the push a GITHUB_TOKEN merge does not announce.
 * @param {string} repo The owner/name repository.
 * @param {object} config The merge bot config.
 * @returns {{workflow: string, ref: string, arguments: string[]}[]} One call per workflow.
 */
export function DispatchCalls(repo, config = CONFIG)
{
    const dispatch = config.dispatchAfterMerge;
    return dispatch.workflows.map(workflow =>
    {
        const values = {
            repo,
            workflow: workflow.file,
            ref: dispatch.ref,
        };
        return {
            workflow: workflow.file,
            ref: dispatch.ref,
            arguments: [
                ...fillArguments(config.gh.dispatch, values),
                ...inputArguments(workflow.inputs, config),
            ],
        };
    });
}

/**
 * The gh calls a merge verdict makes, in order: the merge, then each dispatch.
 * @param {object} pullRequest The pull request to merge.
 * @param {string} repo The owner/name repository.
 * @param {object} config The merge bot config.
 * @returns {{merge: string[], dispatches: object[]}} The merge arguments and the dispatch calls.
 */
export function MergePlan(pullRequest, repo, config = CONFIG)
{
    const values = {
        repo,
        number: pullRequest.number,
        sha: pullRequest.headRefOid,
    };
    return {
        merge: fillArguments(config.gh.merge, values),
        dispatches: DispatchCalls(repo, config),
    };
}

/**
 * The lines a dry run prints for a merge plan, one per gh call in the order they would run.
 * @param {object} pullRequest The pull request the plan merges.
 * @param {{merge: string[], dispatches: object[]}} plan The plan from MergePlan.
 * @param {object} config The merge bot config.
 * @returns {string[]} The log lines.
 */
export function DescribePlan(pullRequest, plan, config = CONFIG)
{
    const calls = [
        plan.merge,
        ...plan.dispatches.map(dispatch => dispatch.arguments),
    ];
    return calls.map(call =>
    {
        return FillText(config.messages.dryRunCall, {
            number: pullRequest.number,
            command: call.join(config.gh.argumentSeparator),
        });
    });
}

function runGh(ghArguments)
{
    return execFileSync(CONFIG.gh.command, ghArguments, { encoding: CONFIG.gh.encoding });
}

function callGh(argumentTemplates, values)
{
    return runGh(fillArguments(argumentTemplates, values));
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

// Runs one gh call; a failure is logged, fails the job at the end, and returns false.
function runLogged(ghArguments, messages, values)
{
    try
    {
        runGh(ghArguments);
        log(messages.success, values);
        return true;
    }
    catch (error)
    {
        log(messages.failure, {
            ...values,
            error: error.message,
        });
        process.exitCode = CONFIG.exit.callFailed;
        return false;
    }
}

function postNotice(context, pullRequest, verdictWord, commentTemplate)
{
    const values = {
        repo: context.repo,
        number: pullRequest.number,
        sha: pullRequest.headRefOid,
        verdict: verdictWord,
    };
    const marker = FillText(CONFIG.messages.commentMarker, values);
    const bodies = JSON.parse(callGh(CONFIG.gh.comments, values));
    if (bodies.some(body => body.includes(marker)))
    {
        log(CONFIG.messages.alreadyCommented, values);
        return;
    }

    const body = FillText(commentTemplate, { marker });
    callGh(CONFIG.gh.comment, {
        ...values,
        body,
    });
    log(CONFIG.messages.commented, values);
}

function mergeAndDispatch(context, pullRequest)
{
    const plan = MergePlan(pullRequest, context.repo);
    if (context.dryRun)
    {
        DescribePlan(pullRequest, plan).forEach(line => console.log(line));
        return;
    }

    const values = {
        number: pullRequest.number,
        sha: pullRequest.headRefOid,
    };
    const mergeMessages = {
        success: CONFIG.messages.merged,
        failure: CONFIG.messages.mergeFailed,
    };
    if (!runLogged(plan.merge, mergeMessages, values))
    {
        return;
    }

    const dispatchMessages = {
        success: CONFIG.messages.dispatched,
        failure: CONFIG.messages.dispatchFailed,
    };
    plan.dispatches.forEach(dispatch =>
    {
        runLogged(dispatch.arguments, dispatchMessages, {
            ...values,
            workflow: dispatch.workflow,
            ref: dispatch.ref,
        });
    });
}

function actOn(context, pullRequest, decision)
{
    const values = {
        number: pullRequest.number,
        ...decision,
    };
    log(CONFIG.messages.decision, values);
    if (decision.verdict === CONFIG.verdicts.merge)
    {
        mergeAndDispatch(context, pullRequest);
        return;
    }
    if (context.dryRun)
    {
        log(CONFIG.messages.dryRun, values);
        return;
    }

    const commentTemplate = CONFIG.messages.comments[decision.verdict];
    if (commentTemplate)
    {
        postNotice(context, pullRequest, decision.verdict, commentTemplate);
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
        const fresh = JSON.parse(callGh(CONFIG.gh.mergeability, values));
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
    const checkRuns = parseJsonLines(callGh(CONFIG.gh.checkRuns, values));
    const firstDecision = DecidePullRequest(pullRequest, checkRuns);
    const needsMergeability = firstDecision.reason === CONFIG.reasons.unknownMergeable;
    const settled = needsMergeability
        ? settleMergeability(context, pullRequest)
        : pullRequest;
    actOn(context, settled, DecidePullRequest(settled, checkRuns));
}

function readContext(argv, environment)
{
    return {
        repo: environment[CONFIG.environment.repository],
        dryRun: argv.slice(CONFIG.flags.firstArgument).includes(CONFIG.flags.dryRun),
    };
}

function main()
{
    const context = readContext(process.argv, process.env);
    const listValues = {
        repo: context.repo,
        base: CONFIG.baseBranch,
        label: CONFIG.label,
    };
    const pullRequests = JSON.parse(callGh(CONFIG.gh.list, listValues));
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
