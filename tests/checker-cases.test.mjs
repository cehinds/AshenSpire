// tests/checker-cases.test.mjs — each data-driven checker passes its good case and reports its
// planted-bad one. Cases, patches and the expected failing names live in checker-cases.json.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FailingResults,
  RunSuite,
  SuiteLanes,
} from './checkers/suites.mjs';
import {
  LoadCheckerCases,
  RepoRoot,
  WithPatchedConfigs,
} from './helpers/checker-cases.mjs';

const CASES = LoadCheckerCases();

function caseOutcome(checkerCase)
{
  return WithPatchedConfigs(checkerCase.configs, checkerCase.patches, configs => RunSuite(
    checkerCase.name,
    {
      check: checkerCase.check,
      lane: SuiteLanes.core,
      on: true,
      configs,
      criteria: checkerCase.criteria,
    },
    RepoRoot,
  ));
}

for (const checkerCase of CASES.checkers)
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
