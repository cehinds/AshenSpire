// The merge bot's decision (tools/merge-on-green.mjs): which labelled pull requests into dev it
// merges, waits on, reports as conflicting or leaves alone. Cases live in the fixture.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
    DecidePullRequest,
    FillText,
    MergeOnGreenConfig,
} from '../tools/merge-on-green.mjs';
import fixture from './fixtures/merge-on-green.json' with { type: 'json' };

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
