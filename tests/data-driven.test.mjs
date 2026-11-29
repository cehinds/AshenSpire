// tests/data-driven.test.mjs — runs the tests/registry.json suites whose lane is discovered.
// One node:test test per checked item; an off suite or item shows as skipped with its reason.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LoadRegistry } from './helpers/test-registry-file.mjs';
import {
  RunSuite,
  SuiteLanes,
  SuitesInLane,
} from './checkers/suites.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NAME_SEPARATOR = ' › ';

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

function registerResult(id, result)
{
  const name = `${id}${NAME_SEPARATOR}${result.name}`;
  if (result.skipped)
  {
    test.skip(`${name}: ${result.detail}`);
    return;
  }
  test(name, () =>
  {
    assert.ok(result.ok, result.detail);
  });
}

for (const { id, suite } of SuitesInLane(LoadRegistry(), SuiteLanes.discovered))
{
  registerOutcome(RunSuite(id, suite, ROOT));
}
