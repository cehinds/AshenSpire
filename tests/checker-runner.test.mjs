// tests/checker-runner.test.mjs — the data-driven suite runner skips off suites and items with
// their reason and fails a suite naming an unknown checker or a missing config file.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LoadRegistry } from './helpers/test-registry-file.mjs';
import {
  FailNamesShown,
  RunSuite,
  SuiteLine,
  SuiteList,
  SuitePassed,
} from './checkers/suites.mjs';
import { Checkers } from './checkers/index.mjs';
import {
  LoadCheckerCases,
  RepoRoot,
  WithPatchedConfigs,
} from './helpers/checker-cases.mjs';

const RUNNER = LoadCheckerCases().runner;
const SUITE_ID = 'runnerFixture';
const LINE_SEPARATOR = '  ';

function runCase(runnerCase)
{
  const suite = runnerCase.suite;
  return WithPatchedConfigs(suite.configs, runnerCase.patches, configs => RunSuite(
    SUITE_ID,
    {
      ...suite,
      configs,
      criteria: {
        ...suite.criteria,
        off: runnerCase.off,
      },
    },
    RepoRoot,
  ));
}

function linePrefix(outcome)
{
  return SuiteLine(outcome, RUNNER.failNamesShown).split(LINE_SEPARATOR)[0];
}

test('an off suite is reported as skipped with its reason', () =>
{
  const outcome = runCase(RUNNER.offSuite);
  assert.equal(outcome.skipped, true);
  assert.equal(outcome.reason, RUNNER.offSuite.suite.reason);
  assert.equal(linePrefix(outcome), RUNNER.offSuite.linePrefix);
});

test('an unknown checker or missing config fails naming the suite', () =>
{
  for (const runnerCase of [RUNNER.unknownChecker, RUNNER.badConfigPath])
  {
    const outcome = runCase(runnerCase);
    assert.equal(SuitePassed(outcome), false);
    assert.match(outcome.error, new RegExp(SUITE_ID));
    assert.equal(linePrefix(outcome), runnerCase.linePrefix);
  }
});

test('an item listed in criteria.off is skipped with its reason, not failed', () =>
{
  const outcome = runCase(RUNNER.offItem);
  const skipped = outcome.results.filter(result => result.skipped);
  assert.deepEqual(skipped.map(result => result.name), Object.keys(RUNNER.offItem.off));
  assert.deepEqual(skipped.map(result => result.detail), Object.values(RUNNER.offItem.off));
  assert.equal(linePrefix(outcome), RUNNER.offItem.linePrefix);
});

test('every committed suite names a known checker and a lane, with a fail-line cap', () =>
{
  const registry = LoadRegistry();
  assert.ok(FailNamesShown(registry) > 0);
  for (const { id, suite } of SuiteList(registry))
  {
    assert.equal(typeof Checkers[suite.check], 'function', `${id} names ${suite.check}`);
    assert.equal(typeof suite.category, 'string', `${id} has a category`);
  }
});
