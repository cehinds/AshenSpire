// tests/ci-stage-placement.test.mjs — the browser full run is a functional
// check, so it runs at the test stage (push to test), not only at release.
//
// A check moves to the stage whose job it is: this pins the full run to a test-stage job and
// forbids the release-only stamp job from running it again. Patterns live in the fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FillTemplate, LoadTestFixture } from './helpers/testFixture.mjs';

const FIXTURE = LoadTestFixture('ci-stage-placement.json');
const WORKFLOW_FOLDER = fileURLToPath(new URL(FIXTURE.workflowFolder, import.meta.url));
const JOB_HEADER = new RegExp(FIXTURE.jobHeader, 'gm');
const WINDOWS_LINE_END = /\r\n/g;
const LINE_END = '\n';
const LIST_SEPARATOR = ' ';
const NEEDS_SEPARATOR = ',';

function readWorkflow(fileName)
{
    const text = readFileSync(join(WORKFLOW_FOLDER, fileName), 'utf8');
    return text.replace(WINDOWS_LINE_END, LINE_END);
}

function jobs(text)
{
    const out = new Map();
    const body = text.slice(text.indexOf(FIXTURE.jobsMarker));
    const marks = [...body.matchAll(JOB_HEADER)];
    marks.forEach((mark, index) =>
    {
        const end = index + 1 < marks.length
            ? marks[index + 1].index
            : body.length;
        out.set(mark[1], body.slice(mark.index, end));
    });
    return out;
}

function ciJobs()
{
    return jobs(readWorkflow(FIXTURE.ciWorkflow));
}

function pattern(rule)
{
    return new RegExp(rule.pattern, rule.flags ?? '');
}

function message(rule, values)
{
    return rule.message && FillTemplate(rule.message, values);
}

function assertRules(
    text,
    expectation,
    values = {},
)
{
    for (const rule of expectation.matches ?? [])
    {
        assert.match(
            text,
            pattern(rule),
            message(rule, values),
        );
    }
    for (const rule of expectation.absent ?? [])
    {
        assert.doesNotMatch(
            text,
            pattern(rule),
            message(rule, values),
        );
    }
    for (const fragment of expectation.includes ?? [])
    {
        assert.ok(text.includes(fragment), `missing ${fragment}`);
    }
}

function assertJobRules(all, expectations)
{
    for (const expectation of expectations)
    {
        const job = all.get(expectation.job);
        assert.ok(job, `the workflow has no ${expectation.job} job`);
        assertRules(
            job,
            expectation,
            { name: expectation.job },
        );
    }
}

function jobsRunning(all, runPattern)
{
    const runs = new RegExp(runPattern);
    return [...all].filter(([, job]) => runs.test(job)).map(([name]) => name);
}

function stageOf(job, summary)
{
    if (new RegExp(summary.testStagePattern).test(job))
    {
        return summary.testStage;
    }
    const release = job.match(new RegExp(summary.releaseStagePattern));
    return release
        ? release[1]
        : null;
}

function listedJobs(
    boundary,
    name,
    summary,
)
{
    const listed = boundary.match(new RegExp(FillTemplate(summary.listPattern, { name })));
    assert.ok(listed, `boundary does not declare ${name}`);
    return listed[1].split(LIST_SEPARATOR).sort();
}

function boundaryNeeds(boundary, summary)
{
    const needs = [...boundary.matchAll(new RegExp(summary.needsPattern, 'g'))][0][1];
    return needs
        .split(NEEDS_SEPARATOR)
        .map((name) => name.trim())
        .filter((name) => name !== summary.stageJob);
}

function gateBranch(
    step,
    claims,
    gate,
)
{
    const start = step.indexOf(FillTemplate(claims.gateLine, { gate }));
    assert.ok(start >= 0, `boundary has no if [ "$${gate}" = 1 ] block`);
    const elseAt = step.indexOf(claims.elseLine, start);
    const fiAt = step.indexOf(claims.fiLine, elseAt);
    assert.ok(elseAt > start && fiAt > elseAt, `${gate} block has no else/fi`);
    return {
        claims: step.slice(start, elseAt),
        otherwise: step.slice(elseAt, fiAt),
    };
}

test('the whole-run probe runs in a test-stage job, not in the release-only stamp job', () =>
{
    const all = ciJobs();
    const probe = FIXTURE.wholeRunProbe;
    const probing = jobsRunning(all, probe.runPattern);
    assert.deepEqual(
        probing,
        probe.expectedJobs,
        `full-run-probe runs in: ${probing.join(', ')}`,
    );
    assertJobRules(all, probe.jobs);
});

test('the boundary stage summary lists the same test and release jobs the job-level if: lines assign', () =>
{
    const all = ciJobs();
    const summary = FIXTURE.boundarySummary;
    const boundary = all.get(summary.job);
    const needed = boundaryNeeds(boundary, summary);
    let staged = 0;
    for (const list of summary.lists)
    {
        const stageJobs = needed.filter((name) => stageOf(all.get(name), summary) === list.stage);
        staged += stageJobs.length;
        const message = `${list.name} differs from the ${list.stage}-stage if: lines`;
        assert.deepEqual(
            listedJobs(
                boundary,
                list.name,
                summary,
            ),
            stageJobs.sort(),
            message,
        );
    }
    assert.equal(
        staged,
        needed.length,
        'a boundary need has no stage',
    );
    const notRun = new RegExp(summary.notRunPattern);
    assert.match(
        boundary,
        notRun,
        'boundary does not print what did not run at this stage',
    );
});

test('the boundary claims print per stage, and only for a stage that ran', () =>
{
    const claims = FIXTURE.boundaryClaims;
    const boundary = ciJobs().get(claims.job);
    const step = boundary.slice(
        boundary.indexOf(claims.stepStart),
        boundary.indexOf(claims.stepEnd),
    );
    const header = new RegExp(claims.unconditionalHeader);
    assert.doesNotMatch(
        step,
        header,
        'the unconditional both-stage claim header is still printed',
    );
    // Each stage's claims sit between its own gate line and the `else` line, and the `else`
    // prints one line saying those claims do not apply to this run.
    for (const gate of claims.gates)
    {
        const branch = gateBranch(
            step,
            claims,
            gate.gate,
        );
        assertRules(branch.claims, {
            matches: gate.claims,
            absent: [gate.forbidden],
        });
        assertRules(branch.otherwise, { matches: [gate.otherwise] });
    }
});

test('every functional job depends on the stage decision and is gated on its functional output', () =>
{
    const all = ciJobs();
    const functional = FIXTURE.functionalJobs;
    assertJobRules(
        all,
        functional.jobs.map((job) => ({
            job,
            matches: functional.matches,
            absent: functional.absent,
        })),
    );
    assertJobRules(all, functional.stageJobs);
});

// The browser-check workflows run on a push to release only when its tree differs from
// origin/test, through the same stage decision as ci.yml, and their gated job waits on it.
test('tutorial-reach, map-camera and quick-start gate their job on the stage output', () =>
{
    const staged = FIXTURE.stagedWorkflows;
    const gatedNeeds = new RegExp(staged.gatedNeeds);
    for (const file of staged.files)
    {
        const text = readWorkflow(file);
        const all = jobs(text);
        assertRules(
            text,
            { matches: staged.workflowMatches },
            { file },
        );
        const stage = all.get(staged.stageJob);
        assert.ok(stage, `${file} has no stage job`);
        assertRules(
            stage,
            { matches: staged.stageMatches },
            { file },
        );
        const gated = [...all].filter(([name, job]) =>
            name !== staged.stageJob && gatedNeeds.test(job)
        );
        const count = gated.length;
        assert.equal(
            count,
            staged.gatedCount,
            `${file} gates ${count} jobs on the stage`,
        );
        const [gatedName, gatedJob] = gated[0];
        const gateMessage = `${file} job ${gatedName} is not gated on needs.stage.outputs.run`;
        assert.match(
            gatedJob,
            new RegExp(staged.gatedIf),
            gateMessage,
        );
    }
});

test('slot-load plants have a dedicated source-only functional job and remain required by the boundary', () =>
{
    const all = ciJobs();
    const plants = FIXTURE.slotLoadPlants;
    assert.deepEqual(jobsRunning(all, plants.plantRunPattern), plants.expectedPlantJobs);
    assertJobRules(all, plants.jobs);
});

test('isolated Windows simulations remain required by the functional boundary', () =>
{
    assertJobRules(ciJobs(), FIXTURE.windowsSimulations.jobs);
});
