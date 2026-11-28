// tools/test-registry.mjs — keeps tests/registry.json listing every test file and test name.
// `node tools/test-registry.mjs` rewrites it, keeping every switch; `--check` fails if stale.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BuildRegistry } from '../tests/helpers/test-registry.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REGISTRY_PATH = 'tests/registry.json';
const ENGINE_SUITE = 'tests/engine.test.js';
const TEST_SUFFIX = '.test.mjs';
const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'scratch',
]);
const KEPT_DOT_DIR = '.github';
const CHECK_FLAG = '--check';
const JSON_INDENT = 2;
const REFRESH_COMMAND = 'npm run tests:registry';

function skipsDirectory(name)
{
  return SKIP_DIRS.has(name) || (name.startsWith('.') && name !== KEPT_DOT_DIR);
}

function walk(directory, found)
{
  for (const entry of readdirSync(directory, { withFileTypes: true }))
  {
    const path = join(directory, entry.name);
    if (entry.isDirectory() && !skipsDirectory(entry.name))
    {
      walk(path, found);
    }
    else if (entry.isFile() && entry.name.endsWith(TEST_SUFFIX))
    {
      found.push(relative(ROOT, path).split(sep).join('/'));
    }
  }
  return found;
}

function readSources()
{
  const files = [ENGINE_SUITE, ...walk(ROOT, [])];
  return new Map(files.map(file => [file, readFileSync(join(ROOT, file), 'utf8')]));
}

function registryText(registry)
{
  return `${JSON.stringify(registry, null, JSON_INDENT)}\n`;
}

function summary(registry)
{
  const files = Object.values(registry.files);
  const tests = files.reduce((count, file) => count + Object.keys(file.tests).length, 0);
  const off = files.reduce(
    (count, file) => count + Object.values(file.tests).filter(value => value === false).length,
    0,
  );
  return `${files.length} files, ${tests} named tests, ${off} switched off`;
}

function refreshRegistry()
{
  const path = join(ROOT, REGISTRY_PATH);
  const currentText = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  const next = BuildRegistry(JSON.parse(currentText), readSources());
  return { path, currentText, nextText: registryText(next), next };
}

function main()
{
  const { path, currentText, nextText, next } = refreshRegistry();
  if (process.argv.includes(CHECK_FLAG))
  {
    const current = currentText === nextText;
    const verdict = current
      ? `${REGISTRY_PATH} is current (${summary(next)}).`
      : `${REGISTRY_PATH} is stale; run \`${REFRESH_COMMAND}\` and commit it.`;
    console.log(`RESULT: ${verdict}`);
    process.exitCode = current
      ? 0
      : 1;
    return;
  }
  writeFileSync(path, nextText);
  console.log(`RESULT: wrote ${REGISTRY_PATH} (${summary(next)}).`);
}

main();
