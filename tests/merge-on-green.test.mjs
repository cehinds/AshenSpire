// The merge bot (tools/merge-on-green.mjs): which labelled pull requests into dev it merges,
// waits on, reports or leaves alone, and the dispatch calls a merge makes. Cases live in the fixture.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    DecidePullRequest,
    DescribePlan,
    DispatchCalls,
    FillText,
    MergeOnGreenConfig,
    MergePlan,
} from '../tools/merge-on-green.mjs';
import fixture from './fixtures/merge-on-green.json' with { type: 'json' };

const DISPATCH_TRIGGER = /^\s{2}workflow_dispatch:/m;

function checkRunsFor(testCase)
{
    const overrides = testCase.runs ?? {};
    const missing = testCase.missing ?? [];
    const requiredRuns = MergeOnGreenConfig.requiredChecks
        .filter(name => !missing.includes(name))
        .map(name => ({
            name,
            ...fixture.passingRun,
            ...overrides[name],
        }));
    return [
        ...requiredRuns,
        ...(testCase.extraRuns ?? []),
    ];
}

function pullRequestFor(testCase)
{
    return {
        ...fixture.pullRequest,
        ...testCase.pullRequest,
    };
}

function fixtureConfig()
{
    return {
        ...MergeOnGreenConfig,
        dispatchAfterMerge: fixture.dispatch.dispatchAfterMerge,
    };
}

// The workflow_dispatch block of a workflow file: from its trigger line to the next top-level key.
function dispatchBlock(workflowText)
{
    const start = workflowText.search(DISPATCH_TRIGGER);
    const rest = workflowText.slice(start);
    const end = rest.search(/\n\S/);
    return end < 0
        ? rest
        : rest.slice(0, end);
}

for (const testCase of fixture.cases)
{
    test(testCase.name, () =>
    {
        const decision = DecidePullRequest(pullRequestFor(testCase), checkRunsFor(testCase));
        assert.equal(decision.verdict, MergeOnGreenConfig.verdicts[testCase.expect]);
        assert.ok(decision.reason);
    });
}

test(fixture.fillText.name, () =>
{
    const filled = FillText(fixture.fillText.template, fixture.fillText.values);
    assert.equal(filled, fixture.fillText.expected);
});

test(fixture.dispatch.name, () =>
{
    const calls = DispatchCalls(fixture.repo, fixtureConfig());
    assert.deepEqual(calls.map(call => call.arguments), fixture.dispatch.expected);
});

test(fixture.dryRun.name, () =>
{
    const config = fixtureConfig();
    const plan = MergePlan(fixture.pullRequest, fixture.repo, config);
    const lines = DescribePlan(fixture.pullRequest, plan, config);
    assert.equal(lines.length, fixture.dryRun.expectedCommands.length);
    lines.forEach((line, index) =>
    {
        assert.ok(line.endsWith(fixture.dryRun.expectedCommands[index]), line);
    });
});

test(fixture.liveList.name, () =>
{
    const workflows = MergeOnGreenConfig.dispatchAfterMerge.workflows;
    const files = workflows.map(workflow => workflow.file);
    assert.equal(new Set(files).size, files.length);
    for (const workflow of workflows)
    {
        const workflowPath = join(fixture.liveList.workflowFolder, workflow.file);
        const text = readFileSync(workflowPath, fixture.liveList.encoding);
        assert.match(text, DISPATCH_TRIGGER, workflow.file);
        const block = dispatchBlock(text);
        for (const inputName of Object.keys(workflow.inputs ?? {}))
        {
            const inputPattern = FillText(fixture.liveList.inputPattern, { name: inputName });
            assert.match(block, new RegExp(inputPattern), workflow.file);
        }
    }
});
