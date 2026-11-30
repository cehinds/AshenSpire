// tests/checker-runner.test.mjs — the data-driven suite runner skips off suites and items with
// their reason and fails a suite naming a bad checker, lane, config or off item, or no items.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LoadRegistry } from './helpers/test-registry-file.mjs';
import {
  CheckedResults,
  FailingResults,
  FailNamesShown,
  RunSuite,
  SuiteLanes,
  SuiteLine,
  SuiteList,
  SuitePassed,
  SuitesInLane,
} from './checkers/suites.mjs';
import { Checkers } from './checkers/index.mjs';
import { SuiteProblems } from './checkers/suiteRules.mjs';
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

function assertFailsNamingSuite(runnerCase, expectedPrefix)
{
  const outcome = runCase(runnerCase);
  assert.equal(SuitePassed(outcome), false);
  assert.match(outcome.error, new RegExp(SUITE_ID));
  assert.equal(linePrefix(outcome), expectedPrefix);
  if (runnerCase.errorIncludes)
  {
    assert.ok(outcome.error.includes(runnerCase.errorIncludes), outcome.error);
  }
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
    assertFailsNamingSuite(runnerCase, runnerCase.linePrefix);
  }
});

for (const runnerCase of RUNNER.failing)
{
  test(`${runnerCase.name} fails naming the suite`, () =>
  {
    assertFailsNamingSuite(runnerCase, RUNNER.failLinePrefix);
  });
}

test('a suite with an unknown or missing lane runs in the core lane only, where it fails', () =>
{
  const suites = Object.fromEntries(RUNNER.failing
    .filter(runnerCase => !Object.values(SuiteLanes).includes(runnerCase.suite.lane))
    .map(runnerCase => [runnerCase.name, runnerCase.suite]));
  const registry = { suites };
  const core = SuitesInLane(registry, SuiteLanes.core).map(entry => entry.id);
  const discovered = SuitesInLane(registry, SuiteLanes.discovered).map(entry => entry.id);
  assert.deepEqual(core, Object.keys(suites));
  assert.deepEqual(discovered, []);
});

test('an item listed in criteria.off is skipped with its reason and not counted', () =>
{
  const outcome = runCase(RUNNER.offItem);
  const skipped = outcome.results.filter(result => result.skipped);
  assert.deepEqual(skipped.map(result => result.name), Object.keys(RUNNER.offItem.off));
  assert.deepEqual(skipped.map(result => result.detail), Object.values(RUNNER.offItem.off));
  assert.equal(CheckedResults(outcome.results).length, outcome.results.length - skipped.length);
  assert.equal(linePrefix(outcome), RUNNER.offItem.linePrefix);
});

test('a template suite runs its parts after its own template, in order, under one id', () =>
{
  const { partsSuite } = RUNNER;
  const outcome = runCase(partsSuite);
  assert.equal(outcome.error, '');
  assert.deepEqual(outcome.results.map(result => result.name), partsSuite.names);
  assert.deepEqual(FailingResults(outcome).map(result => result.name), partsSuite.failing);
  const skipped = outcome.results.filter(result => result.skipped);
  assert.deepEqual(skipped.map(result => result.name), Object.keys(partsSuite.off));
});

test('a studio oracle with a reason keeps the suite rules', () =>
{
  assert.deepEqual(SuiteProblems(RUNNER.studioOracle.suite), []);
});

test('a derive probe may give a valuesMatch expected value', () =>
{
  assert.deepEqual(SuiteProblems(RUNNER.deriveOracle.suite), []);
});

test('every committed suite names a known checker, a known lane and a category', () =>
{
  const registry = LoadRegistry();
  assert.ok(FailNamesShown(registry) > 0);
  for (const { id, suite } of SuiteList(registry))
  {
    assert.equal(typeof Checkers[suite.check], 'function', `${id} names ${suite.check}`);
    assert.ok(Object.values(SuiteLanes).includes(suite.lane), `${id} names lane ${suite.lane}`);
    assert.equal(typeof suite.category, 'string', `${id} has a category`);
  }
});
