// tests/helpers/checker-case-lane.mjs — registers one node:test test per checker case in a lane.
// A case's `lane` in checker-cases.json picks its test file; a case without one is core.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FailingResults,
  RunSuite,
  SuiteLanes,
} from '../checkers/suites.mjs';
import {
  LoadCheckerCases,
  RepoRoot,
  WithPatchedConfigs,
} from './checker-cases.mjs';

const DEFAULT_CASE_LANE = SuiteLanes.core;

function caseLane(checkerCase)
{
  return checkerCase.lane ?? DEFAULT_CASE_LANE;
}

function caseOutcome(checkerCase)
{
  return WithPatchedConfigs(checkerCase.configs, checkerCase.patches, configs => RunSuite(
    checkerCase.name,
    {
      check: checkerCase.check,
      lane: caseLane(checkerCase),
      on: true,
      configs,
      criteria: checkerCase.criteria,
    },
    RepoRoot,
  ));
}

function registerCase(checkerCase)
{
  test(checkerCase.name, () =>
  {
    const outcome = caseOutcome(checkerCase);
    assert.equal(outcome.error, '');
    assert.ok(outcome.results.length > 0, 'the checker checked nothing');
    const failing = FailingResults(outcome).map(result => result.name).sort();
    assert.deepEqual(failing, [...checkerCase.failing].sort());
  });
}

export function RegisterCheckerCaseLane(lane)
{
  const inLane = LoadCheckerCases().checkers.filter(checkerCase => caseLane(checkerCase) === lane);
  for (const checkerCase of inLane)
  {
    registerCase(checkerCase);
  }
}
