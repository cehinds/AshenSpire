// tests/helpers/checker-cases.mjs — reads tests/fixtures/checker-cases.json and its patches.
// A patch deep-merges into a temp copy of a config, so the real game file is never edited.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CASES_PATH = fileURLToPath(new URL('../fixtures/checker-cases.json', import.meta.url));
const TEMP_PREFIX = 'checker-case-';
const TEXT_ENCODING = 'utf8';
const JSON_INDENT = 2;

export const RepoRoot = fileURLToPath(new URL('../..', import.meta.url));

function isPlainObject(value)
{
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function deepMerge(base, patch)
{
  if (!isPlainObject(base) || !isPlainObject(patch))
  {
    return patch;
  }
  const merged = { ...base };
  for (const [key, value] of Object.entries(patch))
  {
    merged[key] = deepMerge(base[key], value);
  }
  return merged;
}

function patchedCopy(directory, name, path, patch)
{
  const source = JSON.parse(readFileSync(resolve(RepoRoot, path), TEXT_ENCODING));
  const target = join(directory, `${name}.json`);
  const text = JSON.stringify(deepMerge(source, patch), null, JSON_INDENT);
  writeFileSync(target, text);
  return target;
}

export function LoadCheckerCases()
{
  return JSON.parse(readFileSync(CASES_PATH, TEXT_ENCODING));
}

// Runs `body(configs)` with each patched config swapped for its temp copy, then removes the copies.
export function WithPatchedConfigs(configs, patches, body)
{
  const directory = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
  try
  {
    const swapped = { ...configs };
    for (const [name, patch] of Object.entries(patches ?? {}))
    {
      swapped[name] = patchedCopy(directory, name, configs[name], patch);
    }
    return body(swapped);
  }
  finally
  {
    rmSync(directory, {
      recursive: true,
      force: true,
    });
  }
}
