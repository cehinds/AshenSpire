#!/usr/bin/env node
// tools/mg/recordParity.mjs - record or check the parity runs: [--write | --check]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './parityConfig.json' with { type: 'json' };
import { FillMessage } from './mgQueue.js';
import { loadProfile } from '../coresim.mjs';
import { FixturePath, ParityRuns, ReadClassIds, RecordRun } from './parity.js';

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

function run()
{
    const flags = process.argv.slice(config.argvOffset);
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

run();
