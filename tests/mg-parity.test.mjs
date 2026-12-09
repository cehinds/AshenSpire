// tests/mg-parity.test.mjs - the AshenSpire parity suite: seeded headless runs replay to a hash.
// Every value is data in tools/mg/parityConfig.json and tests/fixtures/parity/.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../tools/mg/parityConfig.json' with { type: 'json' };
import canonical from './fixtures/parity/canonical.json' with { type: 'json' };
import { FillMessage } from '../tools/mg/mgQueue.js';
import { loadProfile } from '../tools/coresim.mjs';
import {
    CanonicalJson,
    FixturePath,
    HashState,
    ReadClassIds,
    RecordRun,
} from '../tools/mg/parity.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTests,
);
const CLASS_IDS = ReadClassIds(ROOT);

function readFixture(classId)
{
    const path = FixturePath(ROOT, classId);
    assert.ok(
        existsSync(path),
        FillMessage(config.message.missingFixture, {
            [config.token.classId]: classId,
            [config.token.path]: path,
        }),
    );
    return JSON.parse(readFileSync(path, config.fileEncoding));
}

function allRuns()
{
    return CLASS_IDS.flatMap((classId) =>
    {
        return readFixture(classId).runs;
    });
}

function replayMessage(
    run,
    hash,
)
{
    return FillMessage(config.message.replayDrift, {
        [config.token.classId]: run.classId,
        [config.token.seed]: String(run.seed),
        [config.token.hash]: hash,
        [config.token.expected]: run.finalStateHash,
        [config.token.command]: config.recordCommand,
    });
}

test(config.testName.everyClass, () =>
{
    CLASS_IDS.forEach((classId) =>
    {
        const runs = readFixture(classId).runs;
        assert.ok(
            runs.length >= config.minRunsPerClass,
            FillMessage(config.message.tooFewRuns, {
                [config.token.classId]: classId,
                [config.token.count]: String(runs.length),
                [config.token.min]: String(config.minRunsPerClass),
            }),
        );
    });
});

test(config.testName.enoughRuns, () =>
{
    const total = allRuns().length;
    assert.ok(
        total >= config.minTotalRuns,
        FillMessage(config.message.tooFewTotal, {
            [config.token.count]: String(total),
            [config.token.min]: String(config.minTotalRuns),
        }),
    );
});

const context = loadProfile();

function shiftedRange(range)
{
    return range.map((bound) =>
    {
        return bound + config.cinderProbe.shift;
    });
}

function withShiftedCinders(content)
{
    const rewards = content.balance.rewards;
    const pool = config.cinderProbe.pool;
    const cinders = {
        ...rewards.cinders,
        [pool]: shiftedRange(rewards.cinders[pool]),
    };
    return {
        ...content,
        balance: {
            ...content.balance,
            rewards: {
                ...rewards,
                cinders,
            },
        },
    };
}

allRuns().forEach((run) =>
{
    const name = FillMessage(config.testName.replay, {
        [config.token.classId]: run.classId,
        [config.token.seed]: String(run.seed),
    });
    test(name, () =>
    {
        const replayed = RecordRun(context, run);
        assert.equal(
            replayed.finalStateHash,
            run.finalStateHash,
            replayMessage(run, replayed.finalStateHash),
        );
    });
});

test(config.testName.sortedKeys, () =>
{
    assert.equal(
        HashState(canonical.keysAscending),
        HashState(canonical.keysDescending),
    );
});

test(config.testName.canonicalText, () =>
{
    assert.equal(
        CanonicalJson(canonical.nested),
        canonical.nestedExpected,
    );
});

test(config.testName.arrayOrder, () =>
{
    assert.notEqual(
        HashState(canonical.arrayForward),
        HashState(canonical.arrayReverse),
    );
});

test(config.testName.cinderReward, () =>
{
    const shiftedContext = loadProfile({ adjustContent: withShiftedCinders });
    CLASS_IDS.forEach((classId) =>
    {
        const run = readFixture(classId).runs[0];
        assert.notEqual(
            RecordRun(shiftedContext, run).finalStateHash,
            run.finalStateHash,
        );
    });
});
