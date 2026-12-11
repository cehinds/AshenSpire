#!/usr/bin/env node
// tools/readme-counts.mjs - rewrite the generated README counts; --check compares only.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FillTemplate } from './mechanics/readmeCounts.js';
import config from './readme-counts/readmeCountsConfig.json' with { type: 'json' };
import { CheckReadmeCounts, WriteReadmeCounts } from './readme-counts/readmeCounts.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function check()
{
    const result = CheckReadmeCounts(ROOT);
    console.log(result.line);
    if (!result.ok)
    {
        process.exitCode = config.exitCode.failure;
    }
}

function write()
{
    for (const written of WriteReadmeCounts(ROOT))
    {
        console.log(FillTemplate(config.message.written, written));
    }
}

if (process.argv.includes(config.checkFlag))
{
    check();
}
else
{
    write();
}
