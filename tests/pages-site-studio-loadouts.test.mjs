// A channel-published Studio must read its own channel's loadouts, never the site root's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GENERATED_MODULE = 'src/content/generated/studioLoadouts.js';
const STORE_SOURCE = 'tools/score-studio/loadoutStore.js';
const PERSISTENCE_SOURCE = 'tools/score-studio/studio/scoringPersistence.js';
const TREES_PATTERN = /const SCORE_STUDIO_TREES = \[([^\]]+)\]/;
const QUOTED_PATH = /'([^']+)'/g;
const LOADOUT_IMPORT = /from '([^']*generated\/studioLoadouts\.js)'/;
const CHANNEL_LOAD_CALL = /LoadShippedLoadouts\(fetch, \{ fromSource: isLocalServer \}\)/;

function readSource(path)
{
  return readFileSync(join(ROOT, path), 'utf8');
}

function publishedTrees()
{
  const listed = readSource('tools/pages-site.mjs').match(TREES_PATTERN)[1];
  return [...listed.matchAll(QUOTED_PATH)].map((match) => match[1]);
}

test('the channel tree publishes the generated loadouts module the Studio imports', () =>
{
  const importPath = readSource(STORE_SOURCE).match(LOADOUT_IMPORT)[1];
  const imported = resolve(dirname(join(ROOT, STORE_SOURCE)), importPath);
  const relativePath = imported.slice(ROOT.length + 1).replaceAll('\\', '/');
  assert.equal(relativePath, GENERATED_MODULE);
  const covered = publishedTrees().some((tree) => relativePath.startsWith(`${tree}/`));
  assert.ok(covered, 'SCORE_STUDIO_TREES must publish the channel-local loadouts module');
});

test('the published Studio loads loadouts from its channel, not the site root', () =>
{
  assert.match(readSource(PERSISTENCE_SOURCE), CHANNEL_LOAD_CALL);
});
