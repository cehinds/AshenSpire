#!/usr/bin/env node
// tools/mg-done.mjs - mark MG slices done: node tools/mg-done.mjs <slice>... --evidence "<text>"
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './mg/mgConfig.json' with { type: 'json' };
import { CheckHandoff, HeadCommit, LowerRatchets, MarkDone, ParseDoneArgs } from './mg/mgDone.js';
import { FillMessage, ReadEpic, ReadQueue, SummariseQueue, WriteQueue } from './mg/mgQueue.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function fail(message)
{
    console.log(message);
    process.exitCode = config.exitCode.failure;
}

function printRatchets()
{
    LowerRatchets(ROOT).forEach((result) =>
    {
        console.log(FillMessage(config.message.ratchetResult, {
            [config.token.command]: result.command,
            [config.token.code]: String(result.exitCode),
        }));
        if (result.exitCode !== 0)
        {
            process.exitCode = config.exitCode.failure;
        }
    });
}

function refusalOf(parsed, queue)
{
    const handoff = CheckHandoff(ROOT);
    if (!handoff.ok)
    {
        return handoff.reason;
    }
    if (!parsed.details.evidence)
    {
        return config.message.evidenceRequired;
    }
    if (parsed.sliceIds.length === 0)
    {
        return config.message.noSliceIds;
    }
    return queue
        ? null
        : config.message.noQueue;
}

function markDone(parsed, queue)
{
    const details = {
        ...parsed.details,
        commit: parsed.details.commit ?? HeadCommit(ROOT),
    };
    const done = MarkDone(
        queue,
        ReadEpic(ROOT),
        parsed.sliceIds,
        details,
    );
    WriteQueue(done, ROOT);
    return done;
}

function run()
{
    const parsed = ParseDoneArgs(process.argv.slice(config.argvOffset));
    const queue = ReadQueue(ROOT);
    const refusal = refusalOf(parsed, queue);
    if (refusal)
    {
        fail(refusal);
        return;
    }
    try
    {
        const done = markDone(parsed, queue);
        if (!parsed.skipRatchets)
        {
            printRatchets();
        }
        console.log(FillMessage(config.message.marked, {
            [config.token.summary]: SummariseQueue(done),
        }));
    }
    catch (error)
    {
        fail(error.message);
    }
}

run();
