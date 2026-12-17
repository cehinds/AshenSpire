// tools/mg/mgDone.js - mark MG slices done once the hand-off is rewritten, then lower ratchets.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import config from './mgConfig.json' with { type: 'json' };
import { FillMessage, SeedQueue } from './mgQueue.js';
import { BuildMaintenanceSlice, IsTracked, LineCountOf } from './mgNext.js';

function refuse(message)
{
    return {
        ok: false,
        reason: message,
    };
}

function isHandoffRewritten(root)
{
    if (!IsTracked(config.handoffPath, root))
    {
        return true;
    }
    return !GitExitsClean(
        [
            ...config.gitDiffArgs,
            config.handoffPath,
        ],
        root,
    );
}

function unknownSliceError(sliceId)
{
    return new Error(FillMessage(config.message.unknownSlice, { [config.token.id]: sliceId }));
}

function maintenanceIdOf(sessionNumber)
{
    return BuildMaintenanceSlice(sessionNumber).id;
}

function markSlice(
    slice,
    details,
    session,
)
{
    return {
        ...slice,
        status: config.status.done,
        commit: details.commit,
        evidence: details.evidence,
        doneSession: session,
    };
}

function maintenanceSlicesToAdd(
    queue,
    sliceIds,
    nextSession,
)
{
    const maintenanceId = maintenanceIdOf(nextSession);
    const isQueued = queue.slices.some((slice) =>
    {
        return slice.id === maintenanceId;
    });
    if (isQueued || !sliceIds.includes(maintenanceId))
    {
        return [];
    }
    return [BuildMaintenanceSlice(nextSession)];
}

function assertKnownIds(
    queue,
    sliceIds,
    nextSession,
)
{
    const allowedIds = [
        ...queue.slices.map((slice) =>
        {
            return slice.id;
        }),
        maintenanceIdOf(nextSession),
    ];
    sliceIds.forEach((sliceId) =>
    {
        if (!allowedIds.includes(sliceId))
        {
            throw unknownSliceError(sliceId);
        }
    });
}

function assertValidSession(session)
{
    if (Number.isInteger(session) && session >= 0)
    {
        return;
    }
    throw new Error(
        FillMessage(config.message.badSession, { [config.token.session]: String(session) }),
    );
}

function slicesWithMarks(
    queue,
    sliceIds,
    details,
    session,
)
{
    const nextSession = queue.session + config.sessionStep;
    return [
        ...queue.slices,
        ...maintenanceSlicesToAdd(
            queue,
            sliceIds,
            nextSession,
        ),
    ].map((slice) =>
    {
        return sliceIds.includes(slice.id)
            ? markSlice(
                slice,
                details,
                session,
            )
            : slice;
    });
}

/**
 * Whether a git command exits with status 0.
 * @param {string[]} args Git arguments.
 * @param {string} root Folder to run in.
 * @returns {boolean} True on a clean exit.
 */
export function GitExitsClean(args, root)
{
    const result = spawnSync(
        config.gitCommand,
        args,
        {
            cwd: root,
            stdio: config.gitStdio,
        },
    );
    return result.status === 0;
}

/**
 * Refuse a hand-off that is missing, too long, or not rewritten since HEAD.
 * @param {string} root Repo root folder.
 * @returns {{ok: boolean, reason: string|null}} Whether to go on, and why not.
 */
export function CheckHandoff(root)
{
    if (!existsSync(resolve(root, config.handoffPath)))
    {
        return refuse(FillMessage(config.message.handoffMissing, {
            [config.token.path]: config.handoffPath,
        }));
    }
    const lines = LineCountOf(config.handoffPath, root);
    if (lines > config.handoffMaxLines)
    {
        return refuse(FillMessage(config.message.handoffTooLong, {
            [config.token.path]: config.handoffPath,
            [config.token.lines]: String(lines),
            [config.token.max]: String(config.handoffMaxLines),
        }));
    }
    if (!isHandoffRewritten(root))
    {
        return refuse(FillMessage(config.message.handoffUnchanged, {
            [config.token.path]: config.handoffPath,
        }));
    }
    return {
        ok: true,
        reason: null,
    };
}

/**
 * Mark slices done, move the session on once, and unblock their dependents.
 * @param {object} queue The queue.
 * @param {object} epic The parsed epic.
 * @param {string[]} sliceIds Queue slice ids, or the next maintenance id.
 * @param {{evidence: string, commit: string, session?: number}} details What was done.
 * @returns {object} A new queue; inputs are not changed.
 */
export function MarkDone(
    queue,
    epic,
    sliceIds,
    details,
)
{
    const nextSession = queue.session + config.sessionStep;
    const session = details.session ?? nextSession;
    assertValidSession(session);
    assertKnownIds(
        queue,
        sliceIds,
        nextSession,
    );
    return SeedQueue(
        epic,
        {
            session,
            slices: slicesWithMarks(
                queue,
                sliceIds,
                details,
                session,
            ),
        },
    );
}

/**
 * Throw when a ratchet command carries the forbidden raise flag.
 * @param {string[][]} commands Argument lists for node.
 * @returns {string[][]} The same commands.
 */
export function CheckRatchetCommands(commands)
{
    const hasForbidden = commands.some((args) =>
    {
        return args.includes(config.forbiddenRatchetFlag);
    });
    if (hasForbidden)
    {
        throw new Error(FillMessage(config.message.ratchetForbidden, {
            [config.token.flag]: config.forbiddenRatchetFlag,
        }));
    }
    return commands;
}

/**
 * Run each configured ratchet command so its baseline can only drop.
 * @param {string} root Repo root folder.
 * @returns {{command: string, exitCode: number|null}[]} One result per command.
 */
export function LowerRatchets(root)
{
    return CheckRatchetCommands(config.ratchetCommands).map((args) =>
    {
        const result = spawnSync(
            process.execPath,
            args,
            {
                cwd: root,
                stdio: config.ratchetStdio,
            },
        );
        return {
            command: args.join(config.wordSeparator),
            exitCode: result.status,
        };
    });
}

/**
 * Short hash of HEAD.
 * @param {string} root Repo root folder.
 * @returns {string} The short commit hash.
 */
export function HeadCommit(root)
{
    return execFileSync(
        config.gitCommand,
        config.gitHeadArgs,
        {
            cwd: root,
            encoding: config.encoding,
        },
    ).trim();
}

/**
 * Split command-line words into slice ids, details and the ratchet switch.
 * @param {string[]} argv Words after the script name.
 * @returns {{sliceIds: string[], details: object, skipRatchets: boolean}} The parsed command.
 */
export function ParseDoneArgs(argv)
{
    const parsed = {
        sliceIds: [],
        details: {},
        skipRatchets: false,
        pendingKey: null,
    };
    argv.forEach((word) =>
    {
        if (parsed.pendingKey)
        {
            parsed.details[parsed.pendingKey] = word;
            parsed.pendingKey = null;
            return;
        }
        if (word === config.flags.noRatchets)
        {
            parsed.skipRatchets = true;
            return;
        }
        const key = config.valueFlagKey[word];
        if (key)
        {
            parsed.pendingKey = key;
            return;
        }
        parsed.sliceIds.push(word);
    });
    if (parsed.details.session !== undefined)
    {
        parsed.details.session = Number(parsed.details.session);
    }
    return {
        sliceIds: parsed.sliceIds,
        details: parsed.details,
        skipRatchets: parsed.skipRatchets,
    };
}
