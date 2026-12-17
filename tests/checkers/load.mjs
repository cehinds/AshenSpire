// tests/checkers/load.mjs — loads the files a data-driven suite names in its `configs`.
// Each name gives a list of { path, data, text, error }, so a glob and a single path read alike.

import { globSync, readFileSync } from 'node:fs';
import { extname, relative, resolve, sep } from 'node:path';
import { ParseKeyedPath, ReadKeyText } from '../../tools/score-studio/contentEditor/keyedPath.js';

const TEXT_ENCODING = 'utf8';
const JSON_EXTENSION = '.json';
const GLOB_CHARACTERS = /[*?[{]/;
const POSIX_SEPARATOR = '/';

function isGlob(pattern)
{
  return GLOB_CHARACTERS.test(pattern);
}

function repoPath(root, path)
{
  return relative(root, path).split(sep).join(POSIX_SEPARATOR);
}

function parsedEntry(root, absolute)
{
  const text = readFileSync(absolute, TEXT_ENCODING);
  const entry = {
    path: repoPath(root, absolute),
    data: null,
    text,
    error: '',
  };
  if (extname(absolute) !== JSON_EXTENSION)
  {
    return entry;
  }
  try
  {
    entry.data = JSON.parse(text);
  }
  catch (error)
  {
    entry.error = error.message;
  }
  return entry;
}

function matchedPaths(root, pattern)
{
  if (!isGlob(pattern))
  {
    return [resolve(root, pattern)];
  }
  const matches = globSync(pattern, { cwd: root }).sort();
  if (!matches.length)
  {
    throw new Error('the glob matches no file');
  }
  return matches.map(match => resolve(root, match));
}

// A keyed path (file.json#key) loads one key of a module settings file as its own entry.
function keyedEntry(root, pattern)
{
  const target = ParseKeyedPath(pattern);
  const file = readFileSync(resolve(root, target.file), TEXT_ENCODING);
  const text = ReadKeyText(file, target);
  return {
    path: pattern,
    data: JSON.parse(text),
    text,
    error: '',
  };
}

export function LoadConfig(root, pattern)
{
  if (typeof pattern !== 'string' || !pattern)
  {
    throw new Error(`config path must be a repo path or glob, got ${JSON.stringify(pattern)}`);
  }
  try
  {
    if (ParseKeyedPath(pattern).key !== undefined)
    {
      return [keyedEntry(root, pattern)];
    }
    return matchedPaths(root, pattern).map(path => parsedEntry(root, path));
  }
  catch (error)
  {
    throw new Error(`config ${pattern} cannot be read: ${error.message}`);
  }
}

export function LoadConfigs(root, configs)
{
  const loaded = {};
  for (const [name, pattern] of Object.entries(configs ?? {}))
  {
    loaded[name] = LoadConfig(root, pattern);
  }
  return loaded;
}

// The parsed JSON of a config that names one file; a parse error or a second match fails here.
export function SingleData(configs, name)
{
  const entries = configs?.[name] ?? [];
  if (entries.length !== 1)
  {
    throw new Error(`config ${name} must name exactly one file, found ${entries.length}`);
  }
  const [entry] = entries;
  if (entry.error)
  {
    throw new Error(`config ${name} (${entry.path}) is not valid JSON: ${entry.error}`);
  }
  return entry.data ?? entry.text;
}
