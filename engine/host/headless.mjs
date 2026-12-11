#!/usr/bin/env node
// node engine/host/headless.mjs run <game> <script.json> [--seed N] [--out file] [--confirm id]
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import config from './hostConfig.json' with { type: 'json' };
import { CommandMessage } from '../commands/schemaCheck.js';
import { RunScript } from './headlessHost.js';

const CLI = config.cli;

const FLAG_READERS = {
    [CLI.seed]: (parsed, value) =>
    {
        const seed = Number(value);

        if (!Number.isSafeInteger(seed))
        {
            return null;
        }

        return {
            ...parsed,
            seed,
        };
    },
    [CLI.out]: (parsed, value) =>
    {
        return {
            ...parsed,
            out: value,
        };
    },
    [CLI.confirm]: (parsed, value) =>
    {
        return {
            ...parsed,
            confirm: [...parsed.confirm, value],
        };
    },
};

function readFlags(flagWords)
{
    let parsed = {
        confirm: [],
    };

    for (let wordIndex = 0; wordIndex < flagWords.length; wordIndex += 1)
    {
        const reader = FLAG_READERS[flagWords[wordIndex]];
        const value = flagWords[wordIndex + 1];

        if (!reader || value === undefined)
        {
            return null;
        }

        wordIndex += 1;
        parsed = reader(
            parsed,
            value,
        );

        if (!parsed)
        {
            return null;
        }
    }

    return parsed;
}

/**
 * Reads the command line: the run verb, game, script path and flags.
 * @param {string[]} words The arguments after the script name.
 * @returns {object|null} gameId, scriptPath, seed, out and confirm; null when the words are wrong,
 *     a flag lacks its value, or the seed is not a whole number.
 */
export function ParseArguments(words)
{
    const [
        verb,
        gameId,
        scriptPath,
        ...flagWords
    ] = words;

    if (verb !== CLI.run || !gameId || !scriptPath)
    {
        return null;
    }

    const flags = readFlags(flagWords);

    if (!flags)
    {
        return null;
    }

    return {
        gameId,
        scriptPath,
        ...flags,
    };
}

function summary(result)
{
    return CommandMessage(
        config.messages.summary,
        {
            [config.tokens.hash]: result.hash,
            [config.tokens.count]: result.failures.length,
        },
    );
}

function report(result, out)
{
    const text = JSON.stringify(
        result,
        null,
        CLI.jsonIndent,
    );

    if (!out)
    {
        console.log(text);
        return;
    }

    writeFileSync(
        out,
        text,
    );
    console.log(summary(result));
    result.failures.forEach((failure) =>
    {
        console.log(failure);
    });
}

/**
 * Runs the CLI and returns its exit code.
 * @param {string[]} words The arguments after the script name.
 * @returns {Promise<number>} The process exit code.
 */
export async function Main(words)
{
    const parsed = ParseArguments(words);

    if (!parsed)
    {
        console.log(CLI.usage);
        return config.exitCode.failure;
    }

    const script = JSON.parse(readFileSync(
        parsed.scriptPath,
        config.fileEncoding,
    ));
    const result = await RunScript(
        parsed.gameId,
        script,
        parsed,
    );

    report(
        result,
        parsed.out,
    );

    return result.failures.length > 0
        ? config.exitCode.failure
        : config.exitCode.ok;
}

const invokedPath = process.argv[1];

if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href)
{
    process.exitCode = await Main(process.argv.slice(CLI.firstArgument));
}
