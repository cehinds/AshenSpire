#!/usr/bin/env node
// tools/mg/recordParity.mjs - record or check the parity runs: [--write | --check]
// [--switch key=value ...] compares the legacy and switched paths; --env-matrix does it per env.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './parityConfig.json' with { type: 'json' };
import { FillMessage } from './mgQueue.js';
import { loadProfile } from '../coresim.mjs';
import { FixturePath, ParityRuns, ReadClassIds, RecordRun } from './parity.js';
import {
    CompareSwitchPaths,
    LegacyHashes,
    DifferingAssignments,
    ParseSwitchArgs,
    SwitchesByEnvironment,
} from './switchParity.js';
import { SwitchKeys } from '../../engine/core/switches/switches.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function runLine(recorded)
{
    return FillMessage(config.message.runLine, {
        [config.token.classId]: recorded.classId,
        [config.token.seed]: String(recorded.seed),
        [config.token.hash]: recorded.finalStateHash,
    });
}

function writeFixture(classId, recorded)
{
    const path = FixturePath(ROOT, classId);
    const fixture = {
        $note: config.fixtureNote,
        classId,
        runs: recorded,
    };
    mkdirSync(dirname(path), config.mkdirOptions);
    writeFileSync(
        path,
        `${
            JSON.stringify(
                fixture,
                null,
                config.jsonIndent,
            )
        }${config.trailingNewline}`,
    );
    console.log(FillMessage(config.message.written, { [config.token.path]: path }));
}

function recordedHashOf(run)
{
    const path = FixturePath(ROOT, run.classId);
    const fixture = JSON.parse(readFileSync(path, config.fileEncoding));
    const match = fixture.runs.find((candidate) =>
    {
        return candidate.seed === run.seed;
    });
    return match?.finalStateHash;
}

function mismatchLine(recorded, expected)
{
    return FillMessage(config.message.mismatch, {
        [config.token.classId]: recorded.classId,
        [config.token.seed]: String(recorded.seed),
        [config.token.expected]: String(expected),
        [config.token.hash]: recorded.finalStateHash,
    });
}

function checkRuns(recordedRuns)
{
    const mismatches = recordedRuns.filter((recorded) =>
    {
        return recorded.finalStateHash !== recordedHashOf(recorded);
    });
    mismatches.forEach((recorded) =>
    {
        console.log(mismatchLine(recorded, recordedHashOf(recorded)));
    });
    if (mismatches.length > 0)
    {
        process.exitCode = config.exitCode.failure;
        return;
    }
    console.log(config.message.allMatch);
}

function writeAll(recordedRuns, classIds)
{
    classIds.forEach((classId) =>
    {
        writeFixture(
            classId,
            recordedRuns.filter((recorded) =>
            {
                return recorded.classId === classId;
            }),
        );
    });
}

function printSwitchVerdict(runCount)
{
    console.log(FillMessage(config.message.switchesMatch, {
        [config.token.count]: String(runCount),
    }));
}

function switchLabel(overrides)
{
    return Object.entries(overrides).map(([key, value]) =>
    {
        return `${key}${config.switches.assignment}${value}`;
    }).join(config.switches.labelSeparator);
}

function comparisonText(
    template,
    comparison,
    label,
)
{
    return FillMessage(template, {
        [config.token.classId]: comparison.classId,
        [config.token.seed]: String(comparison.seed),
        [config.token.key]: label,
        [config.token.legacyHash]: comparison.legacyHash,
        [config.token.hash]: comparison.switchedHash,
    });
}

function switchMismatches(
    context,
    runs,
    overrides,
    legacyHashes,
)
{
    const label = switchLabel(overrides);
    const comparisons = CompareSwitchPaths(
        context,
        runs,
        overrides,
        legacyHashes,
    );
    comparisons.forEach((comparison) =>
    {
        console.log(comparisonText(
            config.message.switchLine,
            comparison,
            label,
        ));
    });
    return comparisons.filter((comparison) =>
    {
        return !comparison.match;
    }).map((comparison) =>
    {
        return comparisonText(
            config.message.switchMismatch,
            comparison,
            label,
        );
    });
}

function compareAssignments(assignments)
{
    const context = loadProfile();
    const runs = ParityRuns(config, ReadClassIds(ROOT));
    // The legacy path is the same for every assignment, so it is replayed once.
    const legacyHashes = LegacyHashes(context, runs);
    const mismatches = assignments.flatMap((overrides) =>
    {
        return switchMismatches(
            context,
            runs,
            overrides,
            legacyHashes,
        );
    });
    mismatches.forEach((line) =>
    {
        console.log(line);
    });
    if (mismatches.length > 0)
    {
        process.exitCode = config.exitCode.failure;
        return;
    }
    printSwitchVerdict(runs.length * assignments.length);
}

async function compareEnvironmentMatrix()
{
    const assignments = DifferingAssignments(await SwitchesByEnvironment(ROOT));
    if (assignments.length === 0)
    {
        console.log(config.message.noDifferingSwitch);
        console.log(FillMessage(config.message.switchKeysChecked, {
            [config.token.count]: String(SwitchKeys(config.switches.scope).length),
        }));
        return;
    }
    compareAssignments(assignments);
}

async function run()
{
    const flags = process.argv.slice(config.argvOffset);
    if (flags.includes(config.flag.envMatrix))
    {
        await compareEnvironmentMatrix();
        return;
    }
    const overrides = ParseSwitchArgs(flags);
    if (Object.keys(overrides).length > 0)
    {
        compareAssignments([overrides]);
        return;
    }
    const classIds = ReadClassIds(ROOT);
    const context = loadProfile();
    const recordedRuns = ParityRuns(config, classIds).map((parityRun) =>
    {
        return RecordRun(context, parityRun);
    });
    recordedRuns.forEach((recorded) =>
    {
        console.log(runLine(recorded));
    });
    if (flags.includes(config.flag.write))
    {
        writeAll(recordedRuns, classIds);
    }
    if (flags.includes(config.flag.check))
    {
        checkRuns(recordedRuns);
    }
}

await run();
