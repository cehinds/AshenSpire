// tools/studio-version.mjs — a cheap fingerprint of the served checkout: the git HEAD plus the
// modification times of every changed or new file. Workbox precache's revision idea, kept on the
// server so the service worker can ask one question before it trusts its cached code.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import config from './studio-version.json' with { type: 'json' };

const FIRST = 0;
let cached = null;

function git(root, args)
{
  return execFileSync(config.git, args, {
    cwd: root,
    encoding: config.encoding,
    maxBuffer: config.maxBuffer,
  });
}

function modifiedAt(root, name)
{
  try
  {
    return statSync(join(root, name)).mtimeMs;
  }
  catch
  {
    return config.unknownHead;
  }
}

function treeHash(root)
{
  const names = git(root, config.changedArgs).split(config.listSeparator).filter(Boolean);
  const hash = createHash(config.hashAlgorithm);
  names.forEach((name) => hash.update(`${name}${modifiedAt(root, name)}`));
  return hash.digest(config.hashEncoding).slice(FIRST, config.hashLength);
}

/** { head, tree }, recomputed at most once per ttlMs. */
export function StudioVersion(root, now = Date.now())
{
  if (cached && now - cached.at < config.ttlMs && cached.root === root)
  {
    return cached.value;
  }
  const value = {
    head: git(root, config.headArgs).trim(),
    tree: treeHash(root),
  };
  cached = { at: now, root, value };
  return value;
}

export const StudioVersionPath = config.path;

/** Sends the version as JSON; a checkout without git answers with an error the worker ignores. */
export function ReplyWithVersion(res, root)
{
  const { headers } = config;
  try
  {
    res.writeHead(config.okStatus, {
      [headers.contentType]: headers.json,
      [headers.cacheControl]: headers.noStore,
    });
    res.end(JSON.stringify(StudioVersion(root)));
  }
  catch
  {
    res.writeHead(config.errorStatus);
    res.end();
  }
}
