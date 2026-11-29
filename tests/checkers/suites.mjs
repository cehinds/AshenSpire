// tests/checkers/suites.mjs — runs the data-driven suites in tests/registry.json `suites`.
// A suite names a checker or template, its configs and its criteria; a test is one entry.

import { Checkers } from './index.mjs';
import { LoadConfigs } from './load.mjs';
import { CreateProbeCaller, Probes } from './probes/index.mjs';
import { IsKnownLane, SuiteLanes, SuiteProblemCodes, SuiteProblems } from './suiteRules.mjs';
import { Templates } from './templates/index.mjs';

const SUITES_KEY = 'suites';
const RUNNER_KEY = 'runner';
const NOTE_KEY = '$note';
const FAIL_NAMES_FIELD = 'suiteFailNamesShown';
const NAME_JOINER = ', ';
const RULE_JOINER = '; ';
const KNOWN_IDS = Object.freeze({
    templates: Object.keys(Templates),
    probes: Object.keys(Probes),
});

export { SuiteLanes };

function suiteError(id, detail)
{
    return new Error(`suite ${id}: ${detail}`);
}

function isKnownLane(suite)
{
    return IsKnownLane(suite?.lane);
}

function validatedLane(id, suite)
{
    if (!isKnownLane(suite))
    {
        throw suiteError(id, `lane must be one of ${Object.values(SuiteLanes).join(NAME_JOINER)}`);
    }
}

// A wrong lane already fails above, in the core lane; every other broken rule fails here.
function validatedRules(id, suite)
{
    const broken = SuiteProblems(suite, KNOWN_IDS)
        .filter(problem => problem.code !== SuiteProblemCodes.laneUnknown)
        .map(problem => `${problem.code} at ${problem.path}`);
    if (broken.length)
    {
        throw suiteError(id, `breaks suite rules: ${broken.join(RULE_JOINER)}`);
    }
}

function ownRunner(id, suite)
{
    const run = suite.template === undefined
        ? Checkers[suite.check]
        : Templates[suite.template];
    if (typeof run !== 'function')
    {
        throw suiteError(id, `unknown checker ${JSON.stringify(suite.check)}`);
    }
    return {
        label: suite.template ?? suite.check,
        run,
        criteria: suite.criteria ?? {},
    };
}

// The suite's checker or template, then each part in order; the suite's off items reach them all.
function suiteRunners(id, suite)
{
    const off = suite.criteria?.off;
    const parts = (suite.parts ?? []).map(part => ({
        label: part.template,
        run: Templates[part.template],
        criteria: off === undefined
            ? part.criteria ?? {}
            : {
                ...part.criteria,
                off,
            },
    }));
    return [
        ownRunner(id, suite),
        ...parts,
    ];
}

// A name listed in criteria.off is reported as skipped with its reason, never as a pass.
function applyOffItems(results, criteria)
{
    const off = criteria?.off ?? {};
    const names = new Set(results.map(result => result.name));
    const unmatched = Object.keys(off).find(name => !names.has(name));
    if (unmatched !== undefined)
    {
        throw new Error(`off item ${unmatched} matches nothing`);
    }
    return results.map((result) =>
    {
        if (!(result.name in off))
        {
            return result;
        }
        return {
            ...result,
            ok: true,
            skipped: true,
            detail: off[result.name],
        };
    });
}

function runnerResults(
    id,
    runner,
    context,
)
{
    const results = runner.run({
        ...context,
        criteria: runner.criteria,
    });
    if (!Array.isArray(results))
    {
        throw suiteError(id, `checker ${runner.label} returned no result list`);
    }
    return results;
}

function checkedResults(
    id,
    suite,
    root,
)
{
    const runners = suiteRunners(id, suite);
    const configs = LoadConfigs(root, suite.configs);
    const context = {
        configs,
        root,
        probes: CreateProbeCaller({
            configs,
            root,
        }),
    };
    const results = runners.flatMap(runner =>
        runnerResults(
            id,
            runner,
            context,
        )
    );
    const applied = applyOffItems(results, suite.criteria);
    if (!CheckedResults(applied).length)
    {
        throw suiteError(id, 'checked nothing; a suite must check at least one item');
    }
    return applied;
}

export function SuiteList(registry)
{
    const suites = registry?.[SUITES_KEY] ?? {};
    return Object.entries(suites)
        .filter(([id]) => id !== NOTE_KEY)
        .map(([id, suite]) => ({
            id,
            suite,
        }));
}

// A suite with an unknown or missing lane runs in the core lane, where it fails naming itself.
export function SuitesInLane(registry, lane)
{
    return SuiteList(registry).filter(({ suite }) =>
        suite?.lane === lane
        || (lane === SuiteLanes.core && !isKnownLane(suite))
    );
}

// The results that were checked; items switched off in criteria.off are not counted.
export function CheckedResults(results)
{
    return results.filter(result => !result.skipped);
}

// The outcome of one suite: skipped with a reason, an error naming the suite, or its results.
export function RunSuite(
    id,
    suite,
    root,
)
{
    const outcome = {
        id,
        skipped: suite?.on === false,
        reason: suite?.reason ?? '',
        results: [],
        error: '',
    };
    try
    {
        validatedLane(id, suite);
        validatedRules(id, suite);
        if (outcome.skipped)
        {
            return outcome;
        }
        outcome.results = checkedResults(
            id,
            suite,
            root,
        );
    }
    catch (error)
    {
        outcome.skipped = false;
        outcome.error = error.message.startsWith(`suite ${id}`)
            ? error.message
            : `suite ${id}: ${error.message}`;
    }
    return outcome;
}

export function FailingResults(outcome)
{
    return outcome.results.filter(result => !result.ok);
}

export function SuitePassed(outcome)
{
    return !outcome.error && FailingResults(outcome).length === 0;
}

export function FailNamesShown(registry)
{
    const value = registry?.[RUNNER_KEY]?.[FAIL_NAMES_FIELD];
    if (!Number.isSafeInteger(value) || value < 1)
    {
        throw new Error(
            `tests/registry.json runner.${FAIL_NAMES_FIELD} must be a positive whole number`,
        );
    }
    return value;
}

// One report line per suite, the shape the core lane prints: `PASS|FAIL|SKIP  <id>: …`.
export function SuiteLine(outcome, shown)
{
    if (outcome.skipped)
    {
        return `SKIP  ${outcome.id}: ${outcome.reason}`;
    }
    if (outcome.error)
    {
        return `FAIL  ${outcome.error}`;
    }
    const failing = FailingResults(outcome);
    const checked = `${outcome.id}: ${CheckedResults(outcome.results).length} checked`;
    if (!failing.length)
    {
        return `PASS  ${checked}`;
    }
    const names = failing.slice(0, shown).map(result => result.name).join(NAME_JOINER);
    const more = failing.length > shown
        ? ` and ${failing.length - shown} more`
        : '';
    return `FAIL  ${checked}, ${failing.length} failed: ${names}${more}`;
}
