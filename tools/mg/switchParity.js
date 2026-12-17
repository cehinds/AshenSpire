// tools/mg/switchParity.js - replay parity runs on the legacy and a switched path and compare.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from './parityConfig.json' with { type: 'json' };
import switchFiles from '../../engine/core/switches/switchFiles.json' with { type: 'json' };
import { FillMessage } from './mgQueue.js';
import { RecordRun } from './parity.js';
import {
    LegacySwitches,
    LoadSwitches,
    ResolveSwitches,
    SwitchKeys,
} from '../../engine/core/switches/switches.js';

const { switches: switchConfig } = config;

function badArgument(text)
{
    return new Error(FillMessage(
        config.message.badSwitchArgument,
        { [config.token.value]: String(text) },
    ));
}

function parseAssignment(text)
{
    const at = text?.indexOf(switchConfig.assignment) ?? -1;

    if (at < 1)
    {
        throw badArgument(text);
    }

    return [
        text.slice(0, at),
        text.slice(at + switchConfig.assignment.length),
    ];
}

function repoReader(root)
{
    return (path) =>
    {
        const absolute = join(
            root,
            path,
        );

        return existsSync(absolute)
            ? JSON.parse(readFileSync(absolute, config.fileEncoding))
            : undefined;
    };
}

// A value with no engine code would replay the legacy path and report a parity it never tested.
function requireImplemented(overrides)
{
    const entries = SwitchKeys(switchConfig.scope);

    Object.entries(overrides).forEach(([key, value]) =>
    {
        const entry = entries.find((candidate) =>
        {
            return candidate.key === key;
        });

        if (entry.implemented.includes(value))
        {
            return;
        }

        throw new Error(FillMessage(
            config.message.notImplemented,
            {
                [config.token.key]: key,
                [config.token.value]: value,
                [config.token.story]: entry.story,
            },
        ));
    });
}

function distinctValues(byEnvironment, key)
{
    return [...new Set(
        Object.values(byEnvironment).map((switches) =>
        {
            return switches[key];
        }),
    )];
}

/**
 * Reads every --switch key=value pair of the command line.
 * @param {string[]} flags The command-line arguments after the script.
 * @returns {Record<string, string>} The overrides, last one winning.
 */
export function ParseSwitchArgs(flags)
{
    // fromEntries keeps a key such as __proto__ as own data, so validation can reject it.
    const assignments = flags.flatMap((flag, index) =>
    {
        return flag === config.flag.switch
            ? [parseAssignment(flags[index + 1])]
            : [];
    });

    return Object.fromEntries(assignments);
}

/**
 * Gives a profile context the switches it runs under.
 * @param {object} context The game profile context from loadProfile.
 * @param {Record<string, string>} overrides Switch values laid over the legacy values.
 * @returns {object} A new context with a frozen switches record.
 */
export function SwitchedContext(context, overrides)
{
    return {
        ...context,
        switches: ResolveSwitches(
            [overrides],
            switchConfig.scope,
        ),
    };
}

/**
 * Loads the game's switches for every environment.
 * @param {string} root The repository root.
 * @returns {Promise<Record<string, object>>} Switches keyed by environment.
 */
export async function SwitchesByEnvironment(root)
{
    const entries = await Promise.all(
        switchFiles.environments.map(async (environment) =>
        {
            const switches = await LoadSwitches(
                switchConfig.gameId,
                environment,
                repoReader(root),
            );

            return [environment, switches];
        }),
    );

    return Object.fromEntries(entries);
}

/**
 * Lists the switch assignments whose value differs between environments, one per value.
 * @param {Record<string, object>} byEnvironment Switches keyed by environment.
 * @returns {Record<string, string>[]} One single-key override per value of a differing key.
 */
export function DifferingAssignments(byEnvironment)
{
    const keys = Object.keys(LegacySwitches(switchConfig.scope));

    return keys.flatMap((key) =>
    {
        const values = distinctValues(
            byEnvironment,
            key,
        );

        return values.length > 1
            ? values.map((value) =>
            {
                return { [key]: value };
            })
            : [];
    });
}

/**
 * Replays runs on the legacy path, with no switch laid over it.
 * @param {object} context The game profile context from loadProfile.
 * @param {object[]} runs The parity runs.
 * @returns {string[]} Each run's final state hash, in run order.
 */
export function LegacyHashes(context, runs)
{
    const legacyContext = SwitchedContext(
        context,
        {},
    );

    return runs.map((run) =>
    {
        return RecordRun(legacyContext, run).finalStateHash;
    });
}

/**
 * Replays runs with the overrides and pairs their hashes with the legacy path's.
 * @param {object} context The game profile context from loadProfile.
 * @param {object[]} runs The parity runs.
 * @param {Record<string, string>} overrides Switch values for the switched path.
 * @param {string[]|null} legacyHashes LegacyHashes(context, runs) when the caller already has them.
 * @returns {object[]} Per run: classId, seed, legacyHash, switchedHash and match.
 */
export function CompareSwitchPaths(
    context,
    runs,
    overrides,
    legacyHashes = null,
)
{
    requireImplemented(overrides);

    const switchedContext = SwitchedContext(
        context,
        overrides,
    );
    const legacy = legacyHashes ?? LegacyHashes(context, runs);

    return runs.map((run, index) =>
    {
        const legacyHash = legacy[index];
        const switchedHash = RecordRun(switchedContext, run).finalStateHash;

        return {
            classId: run.classId,
            seed: run.seed,
            legacyHash,
            switchedHash,
            match: legacyHash === switchedHash,
        };
    });
}
