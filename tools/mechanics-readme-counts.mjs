#!/usr/bin/env node
// tools/mechanics-readme-counts.mjs - write the mechanics README counts block; --check compares.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './mechanics/readmeCountsConfig.json' with { type: 'json' };
import { Message, PlanReadme, WriteReadme } from './mechanics/readmeCounts.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function check(plan)
{
    if (plan.current !== plan.wanted)
    {
        console.log(Message('drift', { path: config.readmePath }));
        process.exitCode = config.exitCode.failure;
        return;
    }
    console.log(Message('current', {
        path: config.readmePath,
        sentence: plan.sentence,
    }));
}

function write(plan)
{
    WriteReadme(ROOT, plan.wanted);
    console.log(Message('written', {
        path: config.readmePath,
        sentence: plan.sentence,
    }));
}

const plan = PlanReadme(ROOT);
if (process.argv.includes(config.checkFlag))
{
    check(plan);
}
else
{
    write(plan);
}
