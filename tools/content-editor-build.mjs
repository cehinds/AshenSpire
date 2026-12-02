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
    const folder = join(root, CONTENT_API.rebuild.generatedFolder);
    const hashes = new Map();
    for (const name of listing(folder))
    {
        const path = join(folder, name);
        const repoPath = relative(root, path).replace(BACKSLASH, FORWARD_SLASH);
        try
        {
            hashes.set(repoPath, hashFile(path));
        }
        catch
        {
            // A folder entry has no bytes to hash.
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

function stepLabelsFor(savedPath)
{
    const rules = CONTENT_API.rebuild.rules || [];
    const matched = rules.find((rule) => new RegExp(rule.pathPattern).test(savedPath));
    if (matched)
    {
        return matched.stepLabels;
    }
    return new RegExp(CONTENT_API.rebuild.pathPattern).test(savedPath)
        ? [CONTENT_API.rebuild.stepLabel]
        : NO_FILES;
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
