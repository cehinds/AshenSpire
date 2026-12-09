#!/usr/bin/env node
// tools/mg-next.mjs - MG session tooling. --seed writes docs/architecture/mg-queue.json.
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

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

if (process.argv.includes(config.flags.seed))
{
    const queue = SeedQueue(ReadEpic(ROOT), ReadQueue(ROOT));
    WriteQueue(queue, ROOT);
    console.log(FillMessage(config.message.seeded, {
        [config.token.path]: config.queuePath,
        [config.token.summary]: SummariseQueue(queue),
    }));
}
else
{
    console.log(config.message.pickingLater);
    process.exitCode = config.exitCode.failure;
}
