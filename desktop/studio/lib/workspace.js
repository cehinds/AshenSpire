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

function CopyInto(sourceFile, targetFile)
{
  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  fs.copyFileSync(sourceFile, targetFile);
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

function MergeRemoved(context, relativePath)
{
  const workspaceFile = path.join(context.workspaceDir, relativePath);
  const workspaceHash = HashFile(workspaceFile);
  if (!workspaceHash)
  {
    return;
  }
  if (workspaceHash === context.oldFiles[relativePath])
  {
    fs.rmSync(workspaceFile, { force: true });
    context.result.deleted.push(relativePath);
    return;
  }
  context.result.kept.push(relativePath);
}

function MergePresent(context, relativePath)
{
  const workspaceFile = path.join(context.workspaceDir, relativePath);
  const sourceFile = path.join(context.newSnapshotDir, relativePath);
  const workspaceHash = HashFile(workspaceFile);
  if (!workspaceHash)
  {
    CopyInto(sourceFile, workspaceFile);
    context.result.added.push(relativePath);
    return;
  }
  if (workspaceHash === context.newFiles[relativePath])
  {
    return;
  }
  if (workspaceHash === context.oldFiles[relativePath])
  {
    CopyInto(sourceFile, workspaceFile);
    context.result.replaced.push(relativePath);
    return;
  }
  context.result.kept.push(relativePath);
}

function MergeSnapshot(options)
{
  const oldFiles = FilesOf(options.oldFiles);
  const newFiles = FilesOf(options.newFiles);
  const result =
  {
    replaced: [],
    added: [],
    kept: [],
    deleted: [],
  };
  const context = { ...options, oldFiles, newFiles, result };
  const paths = new Set([...Object.keys(oldFiles), ...Object.keys(newFiles)]);
  paths.forEach((relativePath) =>
  {
    if (!IsManaged(relativePath, options.ignore))
    {
      return;
    }
    const merge = relativePath in newFiles ? MergePresent : MergeRemoved;
    merge(context, relativePath);
  });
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
