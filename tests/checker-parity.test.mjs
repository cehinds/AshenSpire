// tests/checker-parity.test.mjs — each shadow template suite gives what its legacy checker gives.
// It compares the live suites item by item, and the checker cases by their failing names.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShadowedSuite, ShadowList, ShadowSuite } from './checkers/shadows.mjs';
import { FailingResults, RunSuite, SuiteLanes } from './checkers/suites.mjs';
import { LoadCheckerCases, RepoRoot, WithPatchedConfigs } from './helpers/checker-cases.mjs';
import { LoadRegistry } from './helpers/test-registry-file.mjs';

const REGISTRY = LoadRegistry();
const CHECKER_CASES = LoadCheckerCases().checkers;
const CASE_LANE = SuiteLanes.core;

function resultRows(outcome)
{
    return outcome.results.map(result => [
        result.name,
        result.ok,
        result.skipped === true,
    ]);
}

// The same checked items, in the same order, each with the same pass and skip.
function assertSameRows(shadowed, legacy)
{
    assert.equal(shadowed.results.length, legacy.results.length);
    assert.deepEqual(resultRows(shadowed), resultRows(legacy));
}

function failingNames(outcome)
{
    return FailingResults(outcome)
        .map(result => result.name)
        .sort();
}

// A case runs once as written for the legacy checker and once through the shadow's template.
function caseSuites(
    checkerCase,
    shadow,
    configs,
)
{
    const shared = {
        lane: CASE_LANE,
        on: true,
        configs,
    };
    return {
        legacy: {
            ...shared,
            check: checkerCase.check,
            criteria: checkerCase.criteria,
        },
        shadow: {
            ...shared,
            template: shadow.template,
            criteria: checkerCase.shadowCriteria ?? checkerCase.criteria,
        },
    };
}

function caseOutcomes(checkerCase, shadow)
{
    return WithPatchedConfigs(
        checkerCase.configs,
        checkerCase.patches,
        (configs) =>
        {
            const suites = caseSuites(
                checkerCase,
                shadow,
                configs,
            );
            return {
                legacy: RunSuite(
                    checkerCase.name,
                    suites.legacy,
                    RepoRoot,
                ),
                shadow: RunSuite(
                    checkerCase.name,
                    suites.shadow,
                    RepoRoot,
                ),
            };
        },
    );
}

function registerSuiteParity(id, shadow)
{
    test(`${id} gives the same items as ${shadow.shadowOf}`, () =>
    {
        const legacy = RunSuite(
            shadow.shadowOf,
            ShadowedSuite(REGISTRY, shadow),
            RepoRoot,
        );
        const shadowed = RunSuite(
            id,
            ShadowSuite(REGISTRY, shadow),
            RepoRoot,
        );
        assert.equal(legacy.error, '');
        assert.equal(shadowed.error, '');
        assert.equal(shadowed.skipped, legacy.skipped);
        assertSameRows(shadowed, legacy);
    });
}

function registerCaseParity(id, shadow)
{
    const { check } = ShadowedSuite(REGISTRY, shadow);
    const cases = CHECKER_CASES.filter(checkerCase => checkerCase.check === check);
    test(`${id} has checker cases to compare`, () =>
    {
        assert.ok(cases.length > 0, `no checker case uses ${check}`);
    });
    for (const checkerCase of cases)
    {
        test(`${id} gives the same items for case: ${checkerCase.name}`, () =>
        {
            const outcomes = caseOutcomes(checkerCase, shadow);
            assert.equal(outcomes.shadow.error, outcomes.legacy.error);
            assertSameRows(outcomes.shadow, outcomes.legacy);
            assert.deepEqual(failingNames(outcomes.shadow), failingNames(outcomes.legacy));
        });
    }
}

for (const { id, shadow } of ShadowList(REGISTRY))
{
    registerSuiteParity(id, shadow);
    registerCaseParity(id, shadow);
}
