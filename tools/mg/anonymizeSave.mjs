#!/usr/bin/env node
// tools/mg/anonymizeSave.mjs - anonymize a save export into the real-save corpus.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './anonymizeConfig.json' with { type: 'json' };
import { FillMessage } from './mgQueue.js';
import { AnonymizeEnvelope, FindPersonalText, FindingMessage } from './anonymize.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function fail(message)
{
    console.error(message);
    process.exitCode = config.exitCode.failure;
}

function usageMessage()
{
    return FillMessage(config.message.usage, { [config.token.usage]: config.usage });
}

function parseArguments(args)
{
    const inputPath = args.find((argument, index) =>
    {
        const isFlag = argument.startsWith(config.flagPrefix);
        const isOutValue = args[index - config.valueOffset] === config.flag.out;
        return !isFlag && !isOutValue;
    });
    const name = args.includes(config.flag.out)
        ? args[args.indexOf(config.flag.out) + config.valueOffset]
        : undefined;
    return {
        inputPath,
        name,
        force: args.includes(config.flag.force),
    };
}

function readEnvelope(inputPath)
{
    try
    {
        return JSON.parse(readFileSync(inputPath, config.fileEncoding));
    }
    catch
    {
        throw new Error(FillMessage(config.message.notJson, { [config.token.path]: inputPath }));
    }
}

function writeCorpusFile(outputPath, envelope)
{
    mkdirSync(dirname(outputPath), config.mkdirOptions);
    const text = JSON.stringify(
        envelope,
        null,
        config.jsonIndent,
    );
    writeFileSync(outputPath, `${text}${config.trailingNewline}`);
}

function outputPathFor(name, force)
{
    if (!new RegExp(config.namePattern).test(name))
    {
        fail(FillMessage(config.message.badName, { [config.token.name]: name }));
        return null;
    }
    const outputPath = join(
        ROOT,
        ...config.outputDir,
        `${name}${config.fileSuffix}`,
    );
    if (existsSync(outputPath) && !force)
    {
        fail(FillMessage(config.message.exists, { [config.token.path]: outputPath }));
        return null;
    }
    return outputPath;
}

function anonymizeInto(inputPath, outputPath)
{
    const original = readEnvelope(inputPath);
    const redactionCount = FindPersonalText(original).length;
    const anonymized = AnonymizeEnvelope(original);
    const remaining = FindPersonalText(anonymized);
    if (remaining.length)
    {
        remaining.forEach((finding) =>
        {
            fail(FindingMessage(finding));
        });
        return;
    }
    writeCorpusFile(outputPath, anonymized);
    console.log(FillMessage(config.message.written, {
        [config.token.path]: outputPath,
        [config.token.count]: String(redactionCount),
    }));
}

function run()
{
    const {
        inputPath,
        name,
        force,
    } = parseArguments(process.argv.slice(config.argvOffset));
    if (!inputPath || !name)
    {
        fail(usageMessage());
        return;
    }
    const outputPath = outputPathFor(name, force);
    if (!outputPath)
    {
        return;
    }
    anonymizeInto(inputPath, outputPath);
}

try
{
    run();
}
catch (error)
{
    fail(error.message);
}
