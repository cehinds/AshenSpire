// tests/helpers/data-driven-lane.mjs — registers one node:test test per item a suite lane checks.
// An off suite or item shows as skipped with its reason; a suite error fails naming the suite.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LoadRegistry } from './test-registry-file.mjs';
import { RunSuite, SuitesInLane } from '../checkers/suites.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NAME_SEPARATOR = ' › ';

function registerResult(id, result)
{
    const name = `${id}${NAME_SEPARATOR}${result.name}`;
    if (result.skipped)
    {
        test.skip(`${name}: ${result.detail}`);
        return;
    }
    test(name, (context) =>
    {
        assert.ok(result.ok, result.detail);
        // A passing result with a detail still shows that detail as a diagnostic.
        if (result.detail)
        {
            context.diagnostic(result.detail);
        }
    });
}

function registerOutcome(outcome)
{
    if (outcome.skipped)
    {
        test.skip(`${outcome.id}: ${outcome.reason}`);
        return;
    }
    if (outcome.error)
    {
        test(outcome.id, () =>
        {
            assert.fail(outcome.error);
        });
        return;
    }
    for (const result of outcome.results)
    {
        registerResult(outcome.id, result);
    }
}

export function RegisterSuiteLane(lane)
{
    for (const { id, suite } of SuitesInLane(LoadRegistry(), lane))
    {
        registerOutcome(RunSuite(
            id,
            suite,
            ROOT,
        ));
    }
}
