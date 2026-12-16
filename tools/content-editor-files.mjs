// Reads, lists and writes the owner's game JSON and CSV for the Score Studio "Game content" tab.
import { readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { ApiMessage, CONTENT_API } from './content-editor-config.mjs';
import { CONTENT_STATUS, ContentError } from './content-editor-error.mjs';
import { TextHash } from './content-editor-hash.mjs';
import { WithPathLock } from './content-editor-path-lock.mjs';
import { IsEditableContentPath, OWNER_TOOLS } from './owner/ownerSteps.mjs';
import { CsvShapeProblems } from './score-studio/contentEditor/csvText.js';
import {
    PlayerCalibrationSaveProblem,
    IsPlayerCalibrationPath,
} from './lib/player-calibration-validation.mjs';
import {
    PlayerSourceRulesSaveProblem,
    IsPlayerSourceRulesPath,
} from './lib/player-source-availability.mjs';

const BACKSLASH = /\\/g;
const FORWARD_SLASH = '/';
const PARENT_SEGMENT = '..';
const CARRIAGE_RETURN_LINE = /\r\n?/g;
const NEWLINE = '\n';
const TEXT_ENCODING = 'utf8';
const CREATE_ONLY_FLAG = 'wx';
const ALREADY_EXISTS_CODE = 'EEXIST';
const CSV_EXTENSION = '.csv';

function slashPath(path)
{
    return String(path || '').replace(BACKSLASH, FORWARD_SLASH);
}

function insideRoot(root, absolutePath)
{
    const fromRoot = relative(root, absolutePath);
    const leavesRoot = fromRoot.startsWith(PARENT_SEGMENT) || isAbsolute(fromRoot);
    return fromRoot !== '' && !leavesRoot;
}

function rejectUnsafe(path)
{
    if (!path || isAbsolute(path) || path.split(FORWARD_SLASH).includes(PARENT_SEGMENT))
    {
        throw new ContentError(CONTENT_STATUS.forbidden, ApiMessage('notRepoPath', { path }));
    }
}

function isEditableFolder(folder)
{
    const withSlash = folder.endsWith(FORWARD_SLASH)
        ? folder
        : `${folder}${FORWARD_SLASH}`;
    return OWNER_TOOLS.editableRoots.some((editableRoot) => withSlash.startsWith(editableRoot));
}

/** The absolute path of an owner-editable file; throws ContentError for anything else. */
export function ResolveEditablePath(root, requestedPath)
{
    const path = slashPath(requestedPath);
    rejectUnsafe(path);
    if (!IsEditableContentPath(path))
    {
        throw new ContentError(CONTENT_STATUS.forbidden, ApiMessage('notEditable', { path }));
    }
    const absolutePath = resolve(root, path);
    if (!insideRoot(root, absolutePath))
    {
        throw new ContentError(CONTENT_STATUS.forbidden, ApiMessage('notRepoPath', { path }));
    }
    return absolutePath;
}

// A CSV is written exactly as sent, so its own line endings and comments stay byte for byte.
function prepareCsvText(text)
{
    const [problem] = CsvShapeProblems(text);
    if (problem)
    {
        throw new ContentError(CONTENT_STATUS.badRequest, ApiMessage('notCsv', problem));
    }
    return String(text);
}

function prepareJsonText(text)
{
    const withLineFeeds = String(text).replace(CARRIAGE_RETURN_LINE, NEWLINE);
    const normalized = `${withLineFeeds.trimEnd()}${NEWLINE}`;
    try
    {
        JSON.parse(normalized);
    }
    catch (error)
    {
        const message = ApiMessage('notJson', { error: error.message });
        throw new ContentError(CONTENT_STATUS.badRequest, message);
    }
    return normalized;
}

// The text to write: a JSON file gets LF line endings and one trailing newline, a CSV is kept.
export function PrepareContentText(text, path = '')
{
    return slashPath(path).toLowerCase().endsWith(CSV_EXTENSION)
        ? prepareCsvText(text)
        : prepareJsonText(text);
}

export async function ReadContentFile(root, path)
{
    return readFile(ResolveEditablePath(root, path), TEXT_ENCODING);
}

/** Writes `text` only when the file still hashes to `baseHash`, the text it was opened from. */
export async function SaveContentFile(root, path, text, baseHash)
{
    const absolutePath = ResolveEditablePath(root, path);
    const prepared = PrepareContentText(text, path);
    const canonicalPath = slashPath(relative(await realpath(root), await realpath(absolutePath)));
    const problem = PlayerCalibrationSaveProblem(canonicalPath, prepared)
        || PlayerSourceRulesSaveProblem(canonicalPath, prepared);
    if (problem)
    {
        throw new ContentError(CONTENT_STATUS.badRequest, problem);
    }
    const playerSourceFile = IsPlayerCalibrationPath(canonicalPath)
        || IsPlayerSourceRulesPath(canonicalPath);
    const savedPath = playerSourceFile
        ? canonicalPath
        : slashPath(path);
    return WithPathLock(absolutePath, async () =>
    {
        const onDisk = await readFile(absolutePath, TEXT_ENCODING);
        if (TextHash(onDisk) !== baseHash)
        {
            const message = ApiMessage('staleFile', { path: slashPath(path) });
            throw new ContentError(CONTENT_STATUS.conflict, message, true);
        }
        await writeFile(absolutePath, prepared, TEXT_ENCODING);
        return { path: savedPath };
    });
}

// Create never overwrites: the exclusive flag fails on an existing file instead of replacing it.
// Only the configured one-file-per-entry folders take new files, and never hidden `_` names.
function rejectUncreatable(path)
{
    const slashed = slashPath(path);
    const cut = slashed.lastIndexOf(FORWARD_SLASH);
    const folder = slashed.slice(0, cut);
    const name = slashed.slice(cut + 1);
    const { createFolders, hiddenPrefix } = CONTENT_API;
    if (createFolders.includes(folder) && !name.startsWith(hiddenPrefix))
    {
        return;
    }
    const message = ApiMessage('notCreatable', { path: slashed });
    throw new ContentError(CONTENT_STATUS.forbidden, message);
}

export async function CreateContentFile(root, path, text)
{
    rejectUncreatable(path);
    const absolutePath = ResolveEditablePath(root, path);
    const prepared = PrepareContentText(text, path);
    return WithPathLock(absolutePath, async () =>
    {
        try
        {
            await writeFile(absolutePath, prepared, {
                encoding: TEXT_ENCODING,
                flag: CREATE_ONLY_FLAG,
            });
        }
        catch (error)
        {
            if (error.code !== ALREADY_EXISTS_CODE)
            {
                throw error;
            }
            const message = ApiMessage('fileExists', { path: slashPath(path) });
            throw new ContentError(CONTENT_STATUS.conflict, message, true);
        }
        return { path: slashPath(path) };
    });
}

/** The editable *.json names in one folder, skipping generated `_` files. */
export async function ListContentFolder(root, requestedFolder)
{
    const folder = slashPath(requestedFolder);
    rejectUnsafe(folder);
    if (!isEditableFolder(folder) || !insideRoot(root, resolve(root, folder)))
    {
        const message = ApiMessage('notListable', { path: folder });
        throw new ContentError(CONTENT_STATUS.forbidden, message);
    }
    const { listExtension, hiddenPrefix } = CONTENT_API;
    const names = await readdir(resolve(root, folder));
    return names
        .filter((name) => name.endsWith(listExtension) && !name.startsWith(hiddenPrefix))
        .sort();
}
