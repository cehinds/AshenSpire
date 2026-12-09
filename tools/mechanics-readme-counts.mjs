#!/usr/bin/env node
// tools/mechanics-readme-counts.mjs - write the mechanics README counts block; --check compares.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './mechanics/readmeCountsConfig.json' with { type: 'json' };
import { CheckReadme, FillTemplate, PlanReadme, WriteReadme } from './mechanics/readmeCounts.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function check()
{
    const result = CheckReadme(ROOT);
    console.log(result.line);
    if (!result.ok)
    {
        process.exitCode = config.exitCode.failure;
    }
}

function write()
{
    const plan = PlanReadme(ROOT);
    WriteReadme(ROOT, plan.wanted);
    console.log(FillTemplate(config.message.written, {
        path: config.readmePath,
        sentence: plan.sentence,
    }));
}

if (process.argv.includes(config.checkFlag))
{
    check();
}
else
{
    write();
}
