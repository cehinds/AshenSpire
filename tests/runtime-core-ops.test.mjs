// tests/runtime-core-ops.test.mjs - the core op set (engine/runtime/coreOps.json, SPEC.md 8.1).
// Every case is data in engine/runtime/cases; the rest is tests/fixtures/runtime-core-ops.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/runtime-core-ops.json' with { type: 'json' };
import catalog from '../engine/runtime/coreOps.json' with { type: 'json' };
import stateConfig from '../engine/runtime/stateConfig.json' with { type: 'json' };
import { CoreOps } from '../engine/runtime/coreOps.js';
import { LoadCoreOpCases, RunCoreOpCase } from '../engine/runtime/coreOpCases.mjs';
import { createRuntime } from '../engine/runtime/interpreter.mjs';
import { ReadPath } from '../engine/runtime/statePaths.js';

const NAME = fixture.testName;
const PROBE = fixture.probe;
const CASE_FILES = LoadCoreOpCases();
const NAME_SEPARATOR = catalog.settings.caseRunner.nameSeparator;

function casesOf(op)
{
    return CASE_FILES
        .filter((file) =>
        {
            return file.op === op;
        })
        .flatMap((file) =>
        {
            return file.cases;
        });
}

function probeRuntime(stateVersion)
{
    return createRuntime({
        mechanics: new Map([[PROBE.slug, PROBE.mechanic]]),
        stateVersion,
    });
}

function deepFreeze(value)
{
    if (value !== null && typeof value === typeof fixture)
    {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

CASE_FILES.forEach((file) =>
{
    file.cases.forEach((testCase) =>
    {
        test([file.op, testCase.name].join(NAME_SEPARATOR), () =>
        {
            const verdict = RunCoreOpCase(testCase);

            assert.ok(verdict.ok, verdict.error);
        });
    });
});

test(NAME.catalog, () =>
{
    assert.deepEqual(
        Object.keys(catalog.ops).sort(),
        Object.keys(CoreOps).sort(),
    );

    Object.entries(catalog.ops).forEach(([op, definition]) =>
    {
        assert.equal(typeof definition.params, typeof fixture, op);
        assert.equal(definition.portable, true, op);
        assert.ok(casesOf(op).length >= fixture.minCases, op);
    });
});

test(NAME.caseFiles, () =>
{
    CASE_FILES.forEach((file) =>
    {
        assert.ok(Object.hasOwn(catalog.ops, file.op), file.op);
        file.cases.forEach((testCase) =>
        {
            assert.equal(testCase.step.op, file.op, testCase.name);
        });
    });
});

test(NAME.needsV2, () =>
{
    const legacy = probeRuntime(stateConfig.versions.legacy);

    assert.throws(
        () =>
        {
            legacy.command(PROBE.v1State, PROBE.command);
        },
        {
            message: PROBE.v1Message,
        },
    );
});

test(NAME.unchangedInput, () =>
{
    const generic = probeRuntime(stateConfig.versions.generic);
    const given = deepFreeze(structuredClone(PROBE.state));
    const result = generic.command(given, PROBE.command);

    assert.equal(ReadPath(result.state, PROBE.resultPath), PROBE.result);
    assert.deepEqual(given, PROBE.state);
});
