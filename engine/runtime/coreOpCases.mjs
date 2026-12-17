// Node adapter: loads engine/runtime/cases/<op>.json and runs each case's step as a command.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import catalog from './coreOps.json' with { type: 'json' };
import stateConfig from './stateConfig.json' with { type: 'json' };
import { createRuntime, partialMatch } from './interpreter.mjs';
import { CoreMessage } from './coreOpState.js';
import { ReadPath } from './statePaths.js';

const SETTINGS = catalog.settings;
const RUNNER = SETTINGS.caseRunner;
const MESSAGES = SETTINGS.messages;
const DEFAULT_FOLDER = join(
    dirname(fileURLToPath(import.meta.url)),
    RUNNER.folder,
);

function caseMechanic(testCase)
{
    const commandHandler = {
        on: RUNNER.commandHandlerPrefix + RUNNER.command,
        do: [testCase.step],
    };

    return {
        manifest: {
            id: RUNNER.slug,
        },
        service: {
            handlers: [
                commandHandler,
                ...(testCase.handlers ?? []),
            ],
        },
    };
}

function deepFreeze(value)
{
    if (value !== null && typeof value === SETTINGS.typeName.object)
    {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function runCommand(testCase)
{
    const runtime = createRuntime({
        mechanics: new Map([[RUNNER.slug, caseMechanic(testCase)]]),
        stateVersion: stateConfig.versions.generic,
        environment: RUNNER.environment,
        componentDefaults: testCase.componentDefaults ?? {},
    });
    const command = [RUNNER.slug, RUNNER.command].join(stateConfig.pathSeparator);

    return runtime.command(
        deepFreeze(structuredClone(testCase.state ?? {})),
        command,
        testCase.with ?? {},
    );
}

function checkError(testCase)
{
    const wanted = testCase.expect.error;
    let message = null;

    try
    {
        runCommand(testCase);
    }
    catch (error)
    {
        message = error.message;
    }

    if (message === null)
    {
        throw new Error(CoreMessage(MESSAGES.caseNoError, { value: wanted }));
    }

    if (!message.includes(wanted))
    {
        throw new Error(CoreMessage(MESSAGES.caseWrongError, {
            value: wanted,
            actual: message,
        }));
    }
}

function checkMissing(state, paths)
{
    paths.forEach((path) =>
    {
        const found = ReadPath(state, path);

        if (found !== undefined)
        {
            throw new Error(CoreMessage(MESSAGES.casePresent, {
                path,
                actual: JSON.stringify(found),
            }));
        }
    });
}

function checkEvents(events, wanted)
{
    const names = events.map((event) =>
    {
        return event.name;
    });
    let from = 0;

    wanted.forEach((name) =>
    {
        const found = names.indexOf(name, from);

        if (found < 0)
        {
            throw new Error(CoreMessage(MESSAGES.caseEvents, {
                value: name,
                actual: names.join(SETTINGS.pathListSeparator),
            }));
        }

        from = found + 1;
    });
}

function checkResult(testCase)
{
    const expect = testCase.expect;
    const result = runCommand(testCase);

    partialMatch(
        result.state,
        expect.state ?? {},
        RUNNER.stateLabel,
    );
    checkMissing(result.state, expect.missing ?? []);
    checkEvents(result.events, expect.events ?? []);
}

/**
 * Loads every core op case file.
 * @param {string} folder Folder of <op>.json case files.
 * @returns {{op: string, cases: object[]}[]} One entry per file, in file name order.
 */
export function LoadCoreOpCases(folder = DEFAULT_FOLDER)
{
    return readdirSync(folder)
        .filter((name) =>
        {
            return name.endsWith(RUNNER.fileExtension);
        })
        .sort()
        .map((name) =>
        {
            return JSON.parse(readFileSync(join(folder, name), RUNNER.textEncoding));
        });
}

/**
 * Runs one case: its step as the only step of a command on runtime.state v2.
 * @param {object} testCase { name, state, with, step, handlers, componentDefaults, expect }.
 * @returns {{name: string, ok: boolean, error?: string}} The verdict.
 */
export function RunCoreOpCase(testCase)
{
    try
    {
        if (testCase.expect.error !== undefined)
        {
            checkError(testCase);
        }
        else
        {
            checkResult(testCase);
        }

        return {
            name: testCase.name,
            ok: true,
        };
    }
    catch (error)
    {
        return {
            name: testCase.name,
            ok: false,
            error: error.message,
        };
    }
}
