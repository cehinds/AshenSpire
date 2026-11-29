// tools/test-registry.mjs — keeps tests/registry.json listing every test file and test name.
// `node tools/test-registry.mjs` rewrites it, keeping switches; `--check` fails on lost switches.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BuildRegistry, FileSelection } from '../tests/helpers/test-registry.mjs';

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

// A switch whose test or file is gone would silently turn a test back on, so it fails the check.
// A test not listed yet runs as on and is only counted, so new tests never block a merge.
function orphanedSwitches(current, next)
{
  const orphans = [];
  for (const [path, entry] of Object.entries(current.files))
  {
    const rebuilt = next.files[path];
    if (entry.on === false && !rebuilt)
    {
      orphans.push(`${path} (switched off, now gone)`);
    }
    for (const [name, value] of Object.entries(entry.tests))
    {
      if (value === false && rebuilt?.tests[name] === undefined)
      {
        orphans.push(`${path} › ${name} (switched off, now gone)`);
      }
    }
    orphans.push(...hiddenNewTests(current, path, rebuilt));
  }
  return orphans;
}

// A file skipped because every listed test is off would also skip a new test in it unseen.
function hiddenNewTests(current, path, rebuilt)
{
  const entry = current.files[path];
  const skippedWhole = !FileSelection(current, path).run && entry.on !== false;
  if (!skippedWhole || !rebuilt)
  {
    return [];
  }
  return Object.keys(rebuilt.tests)
    .filter(name => !(name in entry.tests))
    .map(name => `${path} › ${name} (new, in a file that is skipped whole)`);
}

function unlistedCount(current, next)
{
  return Object.entries(next.files).reduce((count, [path, entry]) =>
  {
    const listed = current.files[path]?.tests ?? {};
    return count + Object.keys(entry.tests).filter(name => !(name in listed)).length;
  }, 0);
}

function checkVerdict(currentText, next)
{
  const current = JSON.parse(currentText);
  const orphans = orphanedSwitches(current, next);
  if (orphans.length)
  {
    for (const orphan of orphans)
    {
      console.log(`  ${orphan}`);
    }
    return {
      ok: false,
      text: `${orphans.length} switches no longer match the tests; `
        + `run \`${REFRESH_COMMAND}\` or fix them in ${REGISTRY_PATH}.`,
    };
  }
  const unlisted = unlistedCount(current, next);
  const note = unlisted
    ? `; ${unlisted} new tests run on until \`${REFRESH_COMMAND}\` lists them`
    : '';
  return {
    ok: true,
    text: `every switch in ${REGISTRY_PATH} names a real test (${summary(next)}${note}).`,
  };
}

function main()
{
  const { path, currentText, nextText, next } = refreshRegistry();
  if (process.argv.includes(CHECK_FLAG))
  {
    const verdict = checkVerdict(currentText, next);
    console.log(`RESULT: ${verdict.text}`);
    process.exitCode = verdict.ok
      ? 0
      : 1;
    return;
  }
  writeFileSync(path, nextText);
  console.log(`RESULT: wrote ${REGISTRY_PATH} (${summary(next)}).`);
}

main();
