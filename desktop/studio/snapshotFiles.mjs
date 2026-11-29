// Pure helpers for the Score Studio desktop snapshot: file selection, hashing, manifest.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PATH_SEPARATOR = '/';
const MANIFEST_SCHEMA = 1;
const HASH_ALGORITHM = 'sha256';
const HASH_ENCODING = 'hex';

function IsUnderRoot(filePath, root)
{
  return filePath.startsWith(root + PATH_SEPARATOR);
}

function IsExcluded(filePath, excludePrefixes)
{
  return excludePrefixes.some((prefix) => filePath.startsWith(prefix));
}

export function SelectSnapshotFiles(paths, snapshotConfig)
{
  const { roots, rootFiles, exclude } = snapshotConfig;
  return paths.filter((filePath) =>
  {
    if (IsExcluded(filePath, exclude))
    {
      return false;
    }
    const inRoot = roots.some((root) => IsUnderRoot(filePath, root));
    return inRoot || rootFiles.includes(filePath);
  });
}

export function Sha256Hex(bytes)
{
  return createHash(HASH_ALGORITHM).update(bytes).digest(HASH_ENCODING);
}

export function HashFiles(root, paths)
{
  const hashes = {};
  for (const filePath of [...paths].sort())
  {
    hashes[filePath] = Sha256Hex(readFileSync(join(root, filePath)));
  }
  return hashes;
}

export function BuildManifest(details)
{
  const { channel, version, commit, builtAt, shellVersion, asset, sha256, bytes } = details;
  return {
    schema: MANIFEST_SCHEMA,
    channel,
    version,
    commit,
    builtAt,
    shellVersion,
    snapshot: { asset, sha256, bytes },
  };
}
