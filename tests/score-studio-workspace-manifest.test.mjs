// Every workspace module loads: it is reachable by static imports from a workspace module that
// studioModules.json lists. Only workspaceBoot and the modules boot wires need a manifest row.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import manifest from '../tools/score-studio/studio/studioModules.json' with { type: 'json' };

const STUDIO_DIR = fileURLToPath(new URL('../tools/score-studio/studio/', import.meta.url));
const WORKSPACE_DIR = path.join(STUDIO_DIR, 'workspace');
const WORKSPACE_PREFIX = './workspace/';
const SCRIPT_EXTENSION = '.js';
const RELATIVE_IMPORT = /\bfrom\s+'(\.{1,2}\/[^']+\.js)'|\bimport\(\s*'(\.{1,2}\/[^']+\.js)'\s*\)/g;

function scriptsUnder(folder)
{
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
  {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory())
    {
      return scriptsUnder(full);
    }
    return entry.name.endsWith(SCRIPT_EXTENSION)
      ? [full]
      : [];
  });
}

function importsOf(file)
{
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(RELATIVE_IMPORT)]
    .map((match) => match[1] || match[2])
    .map((specifier) => path.resolve(path.dirname(file), specifier));
}

function reachableFrom(roots)
{
  const seen = new Set();
  const queue = [...roots];
  while (queue.length)
  {
    const file = queue.pop();
    if (seen.has(file))
    {
      continue;
    }
    seen.add(file);
    queue.push(...importsOf(file));
  }
  return seen;
}

test('every studio/workspace script is reachable from a listed workspace module', () =>
{
  const roots = manifest.modules
    .filter((entry) => entry.path.startsWith(WORKSPACE_PREFIX))
    .map((entry) => path.join(STUDIO_DIR, entry.path));
  const reachable = reachableFrom(roots);
  const orphans = scriptsUnder(WORKSPACE_DIR)
    .filter((file) => !reachable.has(file))
    .map((file) => path.relative(STUDIO_DIR, file));
  assert.deepEqual(orphans, []);
});
