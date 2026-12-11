// Builds one project's overlay: copies the shadowed game folders, applies the project's edits to
// the copy, runs the registry's build steps into an out folder, and swaps the finished folder in.
import { execFile } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    renameSync,
    rmSync,
} from 'node:fs';
import { dirname } from 'node:path';
import {
    OverlayConfig,
    OverlayBuildFolders,
    OverlayError,
    OverlayFolders,
    OverlayMessage,
    OverlayMessageKeys,
    OverlayWords,
} from './project-overlay-config.mjs';
import { OverlayAppliers } from './project-overlay-appliers.mjs';
import { OverlayRootsFromArgs } from './lib/overlayRoots.mjs';
import {
    ForgetShadowFingerprints,
    ShadowFingerprint,
    WriteOverlayStamp,
} from './lib/overlayFingerprint.mjs';
import { CopyShadowSource } from './lib/overlaySource.mjs';
import { ParseKeyedPath } from './score-studio/contentEditor/keyedPath.js';
import {
    DefaultProjectId,
    IsProjectId,
} from './score-studio/projects/projectFormat.js';

const {
    build,
    flags,
    outRootToken,
    sourceRootToken,
    types,
} = OverlayWords;
const LINE_BREAK = new RegExp(build.lineSplit);

// Builds of one project share its .next folder, so each waits for the one before it.
const buildQueues = new Map();

function checkProject(projectId)
{
    const valid = typeof projectId === types.string && IsProjectId(projectId);
    if (!valid)
    {
        throw OverlayError(OverlayMessageKeys.badProject);
    }
    if (projectId === DefaultProjectId)
    {
        throw OverlayError(OverlayMessageKeys.defaultProject);
    }
}

function checkPayload(payload)
{
    const isObject = Boolean(payload) && typeof payload === types.object && !Array.isArray(payload);
    if (!isObject)
    {
        throw OverlayError(OverlayMessageKeys.badPayload);
    }
}

function rootsFor(root, folders, gameId)
{
    const args = [
        flags.sourceRoot,
        folders.source,
        flags.outRoot,
        folders.out,
    ];
    const roots = OverlayRootsFromArgs(args, root);
    return {
        ...roots,
        config: OverlayConfig(gameId),
    };
}

function runPayloadGroups(context)
{
    const { appliers } = context;
    for (const group of context.config.payload)
    {
        const apply = appliers[group.applier];
        if (!apply)
        {
            throw OverlayError(OverlayMessageKeys.unknownApplier, { applier: group.applier });
        }
        const present = group.fields.some((field) => field in context.payload);
        if (present)
        {
            apply(context, group);
        }
    }
}

function stepArguments(step, folders)
{
    const tokens = {
        [sourceRootToken]: folders.source,
        [outRootToken]: folders.out,
    };
    return step.args.map((argument) => Object.entries(tokens).reduce(
        (text, [token, folder]) => text.replaceAll(token, folder),
        argument,
    ));
}

function draftedFiles(payload)
{
    return Object.keys(payload.gameContent ?? {}).map((path) => ParseKeyedPath(path).file);
}

function stepIsDue(step, payload)
{
    const hasPayload = (step.whenPayload ?? []).some((field) => payload[field]?.length);
    if (!step.whenDrafted?.length)
    {
        return !step.whenPayload?.length || hasPayload;
    }
    const drafted = draftedFiles(payload);
    return hasPayload || step.whenDrafted.some((file) => drafted.includes(file));
}

function tailOf(text)
{
    const lines = String(text || '').trimEnd().split(LINE_BREAK);
    return lines.slice(-build.tailLines).join(build.lineJoin);
}

/**
 * Runs one build tool from the repository root; resolves to null, or the message of a failure.
 * @param {string} root The repository root.
 * @param {object} step A registry build step.
 * @param {object} folders The overlay folders being built.
 * @param {object} config The expanded registry.
 * @returns {Promise<string | null>} Null on success.
 */
function runStep(root, step, folders, config)
{
    const args = [
        step.tool,
        ...stepArguments(step, folders),
    ];
    const limits = {
        cwd: root,
        maxBuffer: config.buildSteps.maxBufferBytes,
        timeout: config.buildSteps.timeoutMs,
    };
    return new Promise((done) =>
    {
        execFile(process.execPath, args, limits, (error, stdout, stderr) =>
        {
            const message = tailOf(stderr) || tailOf(stdout) || (error && error.message);
            done(error
                ? OverlayMessage(OverlayMessageKeys.stepFailed, { tool: step.tool, message })
                : null);
        });
    });
}

async function runBuildSteps(context, folders)
{
    for (const step of context.config.buildSteps.filter((due) => stepIsDue(due, context.payload)))
    {
        const failure = await context.runStep(context.root, step, folders, context.config);
        if (failure)
        {
            throw OverlayError(OverlayMessageKeys.buildFailed, { message: failure });
        }
    }
}

function swapIn(folders)
{
    rmSync(folders.old, { recursive: true, force: true });
    if (existsSync(folders.base))
    {
        renameSync(folders.base, folders.old);
    }
    renameSync(folders.next, folders.base);
    rmSync(folders.old, { recursive: true, force: true });
}

async function buildOverlayNow(options)
{
    const {
        root,
        projectId,
        payload,
        gameId,
    } = options;
    checkProject(projectId);
    checkPayload(payload);
    const config = OverlayConfig(gameId);
    const folders = OverlayFolders(root, projectId);
    const building = OverlayBuildFolders(folders);
    rmSync(folders.next, { recursive: true, force: true });
    mkdirSync(dirname(building.source), { recursive: true });
    const context = {
        root,
        config,
        payload,
        warnings: [],
        sourceDir: building.source,
        roots: rootsFor(root, building, config.gameId),
        appliers: options.appliers ?? OverlayAppliers,
        runStep: options.runStep ?? runStep,
    };
    try
    {
        const copiedFrom = ShadowFingerprint(root, config.shadowPrefixes);
        CopyShadowSource(root, config.shadowPrefixes, building.source);
        runPayloadGroups(context);
        await runBuildSteps(context, building);
        WriteOverlayStamp(building.base, copiedFrom);
        swapIn(folders);
        ForgetShadowFingerprints();
    }
    catch (error)
    {
        rmSync(folders.next, { recursive: true, force: true });
        throw error;
    }
    return {
        warnings: context.warnings,
        folders,
    };
}

/**
 * Builds a project's overlay into its folder under the repository root.
 * The old overlay stays in place until the new one is complete. Builds of the same project run
 * one at a time, so two requests never clear each other's work folder.
 * @param {object} options root, projectId, payload, and optionally gameId, appliers, runStep.
 * @returns {Promise<{ warnings: string[], folders: object }>} The finished overlay.
 */
export function BuildProjectOverlay(options)
{
    const queueKey = [
        options.root,
        options.projectId,
    ].join(build.queueKeySeparator);
    const previous = buildQueues.get(queueKey) ?? Promise.resolve();
    const run = previous.then(() => buildOverlayNow(options));
    const settled = run.catch(() => undefined);
    buildQueues.set(queueKey, settled);
    settled.then(() =>
    {
        if (buildQueues.get(queueKey) === settled)
        {
            buildQueues.delete(queueKey);
        }
    });
    return run;
}
