#!/usr/bin/env node
// tools/mg-next.mjs - MG session tooling. --seed writes the queue; otherwise prints the next slice.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './mg/mgConfig.json' with { type: 'json' };
import {
    FillMessage,
    ReadEpic,
    ReadQueue,
    SeedQueue,
    SummariseQueue,
    WriteQueue,
} from './mg/mgQueue.js';
import { DescribeSlice, PickNextSlice } from './mg/mgNext.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function fail(message)
{
    console.log(message);
    process.exitCode = config.exitCode.failure;
}

function printNext()
{
    const queue = ReadQueue(ROOT);
    if (!queue)
    {
        fail(config.message.noQueue);
        return;
    }
    const epic = ReadEpic(ROOT);
    const slice = PickNextSlice(queue, epic);
    if (!slice)
    {
        fail(config.message.nothingReady);
        return;
    }
    console.log(
        DescribeSlice(
            slice,
            epic,
            ROOT,
        ).join(config.lineBreak),
    );
}

function seed()
{
    const queue = SeedQueue(ReadEpic(ROOT), ReadQueue(ROOT));
    WriteQueue(queue, ROOT);
    console.log(FillMessage(config.message.seeded, {
        [config.token.path]: config.queuePath,
        [config.token.summary]: SummariseQueue(queue),
    }));
}

if (process.argv.includes(config.flags.seed))
{
    seed();
}
else
{
    printNext();
}
