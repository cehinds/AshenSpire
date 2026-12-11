#!/usr/bin/env node
// tools/contract-diff.mjs - fails when an engine contract breaks without a major bump.
//   node tools/contract-diff.mjs --check [--base=<ref>]    (base defaults to origin/dev)
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './versioning/versioningConfig.json' with { type: 'json' };
import { ContractProblems } from './versioning/contractDiff.mjs';
import { FillText, ReadRootJson } from './versioning/versionText.mjs';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.cli.repoRootFromTools,
);

function git(args)
{
    return spawnSync(
        config.git.command,
        args,
        {
            cwd: ROOT,
            encoding: config.encoding,
        },
    );
}

function baseOf(argv)
{
    const flag = argv.find((arg) => arg.startsWith(config.contracts.baseFlag));
    return flag
        ? flag.slice(config.contracts.baseFlag.length)
        : config.contracts.defaultBase;
}

function baseExists(base)
{
    return git([...config.git.verifyArgs, base + config.git.commitSuffix]).status === 0;
}

function baseSchema(base, file)
{
    const shown = git([...config.git.showArgs, base + config.git.refSeparator + file]);
    return shown.status === 0
        ? JSON.parse(shown.stdout)
        : null;
}

function contractFiles()
{
    return readdirSync(resolve(ROOT, config.contracts.dir))
        .filter((name) => name.endsWith(config.contracts.suffix))
        .sort()
        .map((name) => [config.contracts.dir, name].join(config.contracts.pathSeparator));
}

function main(argv)
{
    const base = baseOf(argv);
    if (!baseExists(base))
    {
        console.error(FillText(config.message.baseMissing, { [config.token.base]: base }));
        process.exitCode = 1;
        return;
    }

    const files = contractFiles();
    const problems = files.flatMap((file) =>
    {
        return ContractProblems(
            file,
            baseSchema(base, file),
            ReadRootJson(ROOT, file),
        );
    });
    problems.forEach((problem) => console.error(problem));
    if (problems.length > 0)
    {
        process.exitCode = 1;
        return;
    }
    console.log(FillText(config.message.ok, {
        [config.token.count]: files.length,
        [config.token.base]: base,
    }));
}

main(process.argv.slice(config.cli.argvStart));
