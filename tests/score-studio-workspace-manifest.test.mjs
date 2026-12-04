// Every workspace module is listed in studioModules.json: an unlisted one is never loaded, and
// UnlistedStudioModules only checks the top-level studio folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import manifest from '../tools/score-studio/studio/studioModules.json' with { type: 'json' };

const STUDIO_DIR = fileURLToPath(new URL('../tools/score-studio/studio/', import.meta.url));
const WORKSPACE_DIR = path.join(STUDIO_DIR, 'workspace');
const SCRIPT_EXTENSION = '.js';
const RELATIVE_PREFIX = './';
const PATH_SEPARATOR = '/';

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

function manifestPath(file)
{
  const relative = path.relative(STUDIO_DIR, file).split(path.sep).join(PATH_SEPARATOR);
  return `${RELATIVE_PREFIX}${relative}`;
}

test('every studio/workspace script is listed in studioModules.json', () =>
{
  const listed = new Set(manifest.modules.map((entry) => entry.path));
  const missing = scriptsUnder(WORKSPACE_DIR)
    .map(manifestPath)
    .filter((modulePath) => !listed.has(modulePath));
  assert.deepEqual(missing, []);
});
