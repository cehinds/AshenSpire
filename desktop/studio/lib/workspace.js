'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const HASH_ALGORITHM = 'sha256';
const PARENT_SEGMENT = '..';
const EMPTY_SEGMENT = '';
const BACKSLASH = '\\';
const PATH_SEPARATOR = '/';
const DRIVE_PATTERN = /^[A-Za-z]:/;

function FilesOf(fileList)
{
    return fileList && fileList.files ? fileList.files : fileList || {};
}

function HashFile(filePath)
{
    try
    {
        const content = fs.readFileSync(filePath);
        return crypto.createHash(HASH_ALGORITHM).update(content).digest('hex');
    }
    catch
    {
        return '';
    }
}

function IsIgnored(relativePath, ignore)
{
    return (ignore || []).some((prefix) => relativePath.startsWith(prefix));
}

// A snapshot path is relative, uses only `/`, and has no empty or `..` segment.
function IsSafePath(relativePath)
{
    if (typeof relativePath !== 'string' || relativePath.includes(BACKSLASH))
    {
        return false;
    }
    if (path.isAbsolute(relativePath) || DRIVE_PATTERN.test(relativePath))
    {
        return false;
    }
    const segments = relativePath.split(PATH_SEPARATOR);
    return !segments.includes(PARENT_SEGMENT) && !segments.includes(EMPTY_SEGMENT);
}

function IsManaged(relativePath, ignore)
{
    return IsSafePath(relativePath) && !IsIgnored(relativePath, ignore);
}

function CopyInto(sourceFile, targetFile, fileSystem = fs)
{
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fileSystem.copyFileSync(sourceFile, targetFile);
}

function SeedWorkspace(snapshotDir, fileList, workspaceDir)
{
    const copied = [];
    Object.keys(FilesOf(fileList)).filter(IsSafePath).forEach((relativePath) =>
    {
        CopyInto(path.join(snapshotDir, relativePath), path.join(workspaceDir, relativePath));
        copied.push(relativePath);
    });
    return copied;
}

const ACTION = { copy: 'copy', remove: 'remove', keep: 'keep' };
const BUCKET = { replaced: 'replaced', added: 'added', kept: 'kept', deleted: 'deleted' };

function PlanRemoved(context, relativePath)
{
    const workspaceHash = HashFile(path.join(context.workspaceDir, relativePath));
    if (!workspaceHash)
    {
        return null;
    }
    const isUnedited = workspaceHash === context.oldFiles[relativePath];
    return {
        relativePath,
        action: isUnedited ? ACTION.remove : ACTION.keep,
        bucket: isUnedited ? BUCKET.deleted : BUCKET.kept,
    };
}

function PlanPresent(context, relativePath)
{
    const workspaceHash = HashFile(path.join(context.workspaceDir, relativePath));
    if (!workspaceHash)
    {
        return { relativePath, action: ACTION.copy, bucket: BUCKET.added };
    }
    if (workspaceHash === context.newFiles[relativePath])
    {
        return null;
    }
    if (workspaceHash === context.oldFiles[relativePath])
    {
        return { relativePath, action: ACTION.copy, bucket: BUCKET.replaced };
    }
    return { relativePath, action: ACTION.keep, bucket: BUCKET.kept };
}

function PlanMerge(context)
{
    const { oldFiles, newFiles, ignore } = context;
    const paths = new Set([...Object.keys(oldFiles), ...Object.keys(newFiles)]);
    const plan = [];
    paths.forEach((relativePath) =>
    {
        if (!IsManaged(relativePath, ignore))
        {
            return;
        }
        const planOne = relativePath in newFiles ? PlanPresent : PlanRemoved;
        const step = planOne(context, relativePath);
        if (step)
        {
            plan.push(step);
        }
    });
    return AddCaseRenames(context, plan);
}

// On a case-insensitive disk, removing `Helper.js` also removes `helper.js`, so the new spelling
// must be copied back even when its bytes already match.
function AddCaseRenames(context, plan)
{
    const removed = new Set(
        plan
            .filter((step) => step.action === ACTION.remove)
            .map((step) => step.relativePath.toLowerCase()),
    );
    const planned = new Set(plan.map((step) => step.relativePath));
    const renamed = Object.keys(context.newFiles).filter((relativePath) =>
    {
        return removed.has(relativePath.toLowerCase()) && !planned.has(relativePath)
            && IsManaged(relativePath, context.ignore);
    });
    const copies = renamed.map((relativePath) =>
    {
        return { relativePath, action: ACTION.copy, bucket: BUCKET.replaced };
    });
    return [...plan, ...copies];
}

function IsFile(file)
{
    try
    {
        return fs.statSync(file).isFile();
    }
    catch
    {
        return false;
    }
}

function ToRelative(workspaceDir, file)
{
    return path.relative(workspaceDir, file).split(path.sep).join('/');
}

// A folder the update turns into a file may only hold files the update removes anyway.
function FolderEmptiesOut(context, relativePath)
{
    const inside = ListWorkspaceFiles(context.workspaceDir, context.ignore, relativePath);
    return inside.every((file) => context.removals.has(file));
}

// A file where a folder must go (or the reverse) is found before anything is written.
// Checks run against the tree as it stands once the planned removals are done.
function CheckCopyStep(context, step)
{
    const target = path.join(context.workspaceDir, step.relativePath);
    if (!IsFile(path.join(context.newSnapshotDir, step.relativePath)))
    {
        throw new Error(`The update has no file ${step.relativePath}.`);
    }
    const isFolder = fs.existsSync(target) && !IsFile(target);
    if (isFolder && !FolderEmptiesOut(context, step.relativePath))
    {
        throw new Error(`${step.relativePath} is a folder in your workspace.`);
    }
    CheckParentFolders(context, target);
}

function CheckParentFolders(context, target)
{
    const { workspaceDir } = context;
    for (let folder = path.dirname(target); folder !== workspaceDir; folder = path.dirname(folder))
    {
        const blocksFolder = IsFile(folder)
            && !context.removals.has(ToRelative(workspaceDir, folder));
        if (blocksFolder)
        {
            throw new Error(`${ToRelative(workspaceDir, folder)} is a file in your workspace.`);
        }
    }
}

function TopMissingFolder(workspaceDir, target)
{
    let missing = '';
    for (let folder = path.dirname(target); !fs.existsSync(folder); folder = path.dirname(folder))
    {
        missing = folder;
        if (folder === workspaceDir)
        {
            break;
        }
    }
    return missing;
}

function BackupFile(context, relativePath)
{
    const source = path.join(context.workspaceDir, relativePath);
    if (!IsFile(source))
    {
        return false;
    }
    CopyInto(source, path.join(context.backupDir, relativePath), fs);
    return true;
}

// Removes a folder whose subfolders hold no files, deepest first; any file left makes it throw.
function RemoveEmptyTree(folder)
{
    fs.readdirSync(folder, { withFileTypes: true }).forEach((entry) =>
    {
        const child = path.join(folder, entry.name);
        if (!entry.isDirectory())
        {
            throw new Error(`${child} still holds a file.`);
        }
        RemoveEmptyTree(child);
    });
    fs.rmdirSync(folder);
}

// Undoes a step that wrote a new path: a file is deleted, an emptied folder tree is left as is.
function RemoveWritten(target)
{
    if (IsFile(target))
    {
        fs.rmSync(target, { force: true });
    }
}

function ApplyStep(context, step, journal)
{
    const target = path.join(context.workspaceDir, step.relativePath);
    const entry = { relativePath: step.relativePath, hadOld: false, createdFolder: '' };
    // Journal only after the backup exists, so a failed backup never rolls back an untouched file.
    entry.hadOld = BackupFile(context, step.relativePath);
    journal.push(entry);
    if (step.action === ACTION.remove)
    {
        fs.rmSync(target, { force: true });
        return;
    }
    if (fs.existsSync(target) && !IsFile(target))
    {
        // Emptied by the removals that ran first; a folder still holding files makes this throw.
        RemoveEmptyTree(target);
    }
    entry.createdFolder = TopMissingFolder(context.workspaceDir, target);
    CopyInto(path.join(context.newSnapshotDir, step.relativePath), target, context.fileSystem);
}

function Rollback(context, journal)
{
    [...journal].reverse().forEach((entry) =>
    {
        const target = path.join(context.workspaceDir, entry.relativePath);
        if (entry.createdFolder)
        {
            fs.rmSync(entry.createdFolder, { recursive: true, force: true });
        }
        if (entry.hadOld)
        {
            CopyInto(path.join(context.backupDir, entry.relativePath), target, fs);
            return;
        }
        RemoveWritten(target);
    });
}

// A rollback that fails too keeps the backup folder, so no old file is lost.
function RollbackOrKeepBackup(context, journal, error)
{
    try
    {
        Rollback(context, journal);
    }
    catch (rollbackError)
    {
        error.message = `${error.message}; rollback failed (${rollbackError.message}),`
            + ` previous files kept in ${context.backupDir}`;
        throw error;
    }
    fs.rmSync(context.backupDir, { recursive: true, force: true });
    throw error;
}

function MergeSnapshot(options)
{
    const context = {
        ...options,
        oldFiles: FilesOf(options.oldFiles),
        newFiles: FilesOf(options.newFiles),
        fileSystem: options.fileSystem || fs,
    };
    context.backupDir = path.join(
        path.dirname(options.workspaceDir),
        `${options.backupPrefix}${Date.now()}`,
    );
    const plan = PlanMerge(context);
    const removals = plan.filter((step) => step.action === ACTION.remove);
    const copies = plan.filter((step) => step.action === ACTION.copy);
    context.removals = new Set(removals.map((step) => step.relativePath));
    copies.forEach((step) => CheckCopyStep(context, step));
    const journal = [];
    try
    {
        // Removals first, so a file that becomes a folder is gone before the folder is made.
        [...removals, ...copies].forEach((step) =>
        {
            ApplyStep(context, step, journal);
        });
    }
    catch (error)
    {
        RollbackOrKeepBackup(context, journal, error);
    }
    fs.rmSync(context.backupDir, { recursive: true, force: true });
    const result = { replaced: [], added: [], kept: [], deleted: [] };
    plan.forEach((step) => result[step.bucket].push(step.relativePath));
    return result;
}

// Every file under the workspace, skipping ignored folders without walking into them.
function ListWorkspaceFiles(workspaceDir, ignore, relativeDir = '')
{
    const found = [];
    const entries = fs.readdirSync(path.join(workspaceDir, relativeDir), { withFileTypes: true });
    entries.forEach((entry) =>
    {
        const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
        if (!entry.isDirectory())
        {
            found.push(relativePath);
            return;
        }
        if (!IsIgnored(`${relativePath}/`, ignore))
        {
            found.push(...ListWorkspaceFiles(workspaceDir, ignore, relativePath));
        }
    });
    return found;
}

function IsEdited(workspaceDir, files, relativePath)
{
    const workspaceHash = HashFile(path.join(workspaceDir, relativePath));
    return workspaceHash !== '' && workspaceHash !== files[relativePath];
}

// Edited base files, and files the workspace has that the base list never had.
function ChangedFiles(workspaceDir, baseFiles, ignore)
{
    const files = FilesOf(baseFiles);
    const present = new Set(ListWorkspaceFiles(workspaceDir, ignore));
    const candidates = new Set([...Object.keys(files), ...present]);
    return [...candidates].filter((relativePath) =>
    {
        return IsManaged(relativePath, ignore) && IsEdited(workspaceDir, files, relativePath);
    });
}

function CopyEditsToRepo(options)
{
    const { workspaceDir, repoDir, baseFiles, ignore } = options;
    const files = FilesOf(baseFiles);
    const result = { copied: [], conflicts: [] };
    ChangedFiles(workspaceDir, files, ignore).forEach((relativePath) =>
    {
        const workspaceFile = path.join(workspaceDir, relativePath);
        const repoFile = path.join(repoDir, relativePath);
        const repoHash = HashFile(repoFile);
        const repoChanged = repoHash !== '' && repoHash !== files[relativePath];
        if (repoChanged && repoHash !== HashFile(workspaceFile))
        {
            result.conflicts.push(relativePath);
            return;
        }
        CopyInto(workspaceFile, repoFile);
        result.copied.push(relativePath);
    });
    return result;
}

function HashTree(rootDir, relativeDir = '')
{
    const hashes = {};
    fs.readdirSync(path.join(rootDir, relativeDir), { withFileTypes: true }).forEach((entry) =>
    {
        const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
        if (entry.isDirectory())
        {
            Object.assign(hashes, HashTree(rootDir, relativePath));
            return;
        }
        hashes[relativePath] = HashFile(path.join(rootDir, relativePath));
    });
    return hashes;
}

// The list sits beside the snapshot folder; a bare folder is hashed instead.
function ListSnapshotFiles(snapshotDir, fileListName)
{
    try
    {
        const listFile = path.join(path.dirname(snapshotDir), fileListName);
        return FilesOf(JSON.parse(fs.readFileSync(listFile, 'utf8')));
    }
    catch
    {
        return HashTree(snapshotDir);
    }
}

function IsRepoFolder(dir, markers)
{
    return (markers || []).every((marker) => fs.existsSync(path.join(dir, marker)));
}

module.exports = {
    ChangedFiles,
    CopyEditsToRepo,
    HashFile,
    IsRepoFolder,
    IsSafePath,
    ListSnapshotFiles,
    MergeSnapshot,
    SeedWorkspace,
};
