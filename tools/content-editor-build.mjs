// After a balance file is saved, rebuilds the generated modules the game reads from it.
// The result lists the generated files the build changed, so the save can report them.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ApiMessage, CONTENT_API } from './content-editor-config.mjs';
import { OWNER_TOOLS, RunSteps } from './owner/ownerSteps.mjs';

const BACKSLASH = /\\/g;
const FORWARD_SLASH = '/';
const NO_FILES = Object.freeze([]);

function hashFile(path)
{
    return createHash(CONTENT_API.rebuild.hash).update(readFileSync(path)).digest('hex');
}

// A missing generated folder reads as no files, so the build can still create them.
function listing(folder)
{
    try
    {
        return readdirSync(folder, { recursive: true });
    }
    catch
    {
        return NO_FILES;
    }
}

function snapshot(root)
{
    const { generatedFolders } = CONTENT_API.rebuild;
    const paths = generatedFolders.flatMap((folder) =>
        listing(join(root, folder)).map((name) => join(folder, name)));
    const hashes = new Map();
    for (const file of [...paths, ...OWNER_TOOLS.generatedFiles])
    {
        const path = join(root, file);
        try
        {
            hashes.set(relative(root, path).replace(BACKSLASH, FORWARD_SLASH), hashFile(path));
        }
        catch
        {
            // Directories and outputs not yet built have no bytes to hash.
        }
    }
    return hashes;
}

function changedFiles(before, after)
{
    return [...after.keys()]
        .filter((path) => before.get(path) !== after.get(path))
        .sort();
}

function failedText(detail)
{
    return ApiMessage('rebuildFailed', { error: detail.slice(0, 300) });
}

function failedRebuild(error)
{
    return {
        rebuilt: NO_FILES,
        error,
    };
}

function ruleFor(savedPath)
{
    if (new RegExp(CONTENT_API.rebuild.pathPattern).test(savedPath))
    {
        return { stepLabels: [CONTENT_API.rebuild.stepLabel] };
    }
    const rules = CONTENT_API.rebuild.rules || [];
    return rules.find((rule) => new RegExp(rule.pathPattern).test(savedPath));
}

/** A direct import or separate render must be explicit, just like a build step. */
export function HasSavePolicy(savedPath)
{
    const rule = ruleFor(savedPath);
    return Boolean(rule?.stepLabels?.length || rule?.reload || rule?.render);
}

function stepLabelsFor(savedPath)
{
    return ruleFor(savedPath)?.stepLabels ?? NO_FILES;
}

/** True when saving this repo path should rebuild the generated modules. */
export function NeedsRebuild(savedPath)
{
    return stepLabelsFor(savedPath).length > 0;
}

/** Runs the build steps for a saved path; returns { rebuilt, error }. */
export function RebuildAfterSave(
    root,
    savedPath,
    runSteps = RunSteps,
    buildSteps = OWNER_TOOLS.buildSteps,
)
{
    const labels = stepLabelsFor(savedPath);
    if (labels.length === 0)
    {
        return {
            rebuilt: NO_FILES,
            error: null,
        };
    }
    const steps = [];
    for (const label of labels)
    {
        const step = buildSteps.find((candidate) => candidate.label === label);
        if (!step)
        {
            return failedRebuild(ApiMessage('rebuildNoStep', { label }));
        }
        steps.push(step);
    }
    const before = snapshot(root);
    const lines = [];
    try
    {
        const result = runSteps(steps, root, (line) => lines.push(line));
        const rebuilt = changedFiles(before, snapshot(root));
        return {
            rebuilt,
            error: result.ok
                ? null
                : failedText(lines.join(' ')),
        };
    }
    catch (error)
    {
        return failedRebuild(failedText(error.message));
    }
}
