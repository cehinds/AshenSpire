// tests/mg-switch-parity.test.mjs - switches and the parity runner: --switch parsing, the env matrix,
// and every switch at its legacy value replaying today's recorded hashes.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cases from './fixtures/mg-switches.json' with { type: 'json' };
import config from '../tools/mg/parityConfig.json' with { type: 'json' };
import { loadProfile } from '../tools/coresim.mjs';
import {
    FixturePath,
    ParityRuns,
    ReadClassIds,
    RecordRun,
} from '../tools/mg/parity.js';
import {
    CompareSwitchPaths,
    DifferingAssignments,
    ParseSwitchArgs,
    SwitchedContext,
} from '../tools/mg/switchParity.js';
import { SwitchKeys } from '../engine/core/switches/switches.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTests,
);
const CLASS_IDS = ReadClassIds(ROOT);
const PROFILE = loadProfile();

function recordedHash(run)
{
    const fixture = JSON.parse(readFileSync(FixturePath(ROOT, run.classId), config.fileEncoding));

    return fixture.runs.find((recorded) =>
    {
        return recorded.seed === run.seed;
    }).finalStateHash;
}

function firstRun()
{
    const [run] = ParityRuns(config, CLASS_IDS);

    return run;
}

test(cases.testName.parityArgs, () =>
{
    assert.deepEqual(
        ParseSwitchArgs(cases.parityArgs.flags),
        cases.parityArgs.expect,
    );
});

test(cases.testName.parityBadArgs, () =>
{
    assert.throws(() =>
    {
        ParseSwitchArgs(cases.parityArgs.badFlags);
    });
});

test(cases.testName.parityInheritedKey, () =>
{
    const overrides = ParseSwitchArgs(cases.parityArgs.inheritedFlags);

    assert.ok(Object.hasOwn(
        overrides,
        cases.parityArgs.inheritedKey,
    ));
    assert.throws(
        () =>
        {
            SwitchedContext(
                {},
                overrides,
            );
        },
        (error) =>
        {
            return error.message.includes(cases.parityArgs.inheritedError);
        },
    );
});

test(cases.testName.parityNotImplemented, () =>
{
    assert.throws(
        () =>
        {
            CompareSwitchPaths(
                {},
                [],
                cases.parityArgs.notImplemented.overrides,
            );
        },
        (error) =>
        {
            return error.message.includes(cases.parityArgs.notImplemented.error);
        },
    );
});

test(cases.testName.differing, () =>
{
    assert.deepEqual(
        DifferingAssignments(cases.differingCase.byEnvironment),
        cases.differingCase.expect,
    );
});

SwitchKeys(config.switches.scope).forEach((entry) =>
{
    test(cases.testName.legacyReplay.replaceAll(cases.nameToken, entry.key), () =>
    {
        const context = SwitchedContext(
            PROFILE,
            { [entry.key]: entry.legacy },
        );

        const run = firstRun();

        assert.equal(
            RecordRun(context, run).finalStateHash,
            recordedHash(run),
        );
    });
});
