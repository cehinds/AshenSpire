#!/usr/bin/env node
// tools/mg-clean.mjs - list session cleanup; add --apply to remove scratch and merged worktrees.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './mg/mgConfig.json' with { type: 'json' };
import { ApplyCleanup, FormatListing, FormatResult, ListCleanup } from './mg/mgClean.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function printLines(lines)
{
    lines.forEach((line) =>
    {
        console.log(line);
    });
}

function run()
{
    const listing = ListCleanup(ROOT);
    if (!process.argv.includes(config.flags.apply))
    {
        printLines(FormatListing(listing));
        return;
    }
    const result = ApplyCleanup(ROOT, listing);
    printLines(FormatResult(result));
    if (result.failures.length > 0)
    {
        process.exitCode = config.exitCode.failure;
    }
}

run();
