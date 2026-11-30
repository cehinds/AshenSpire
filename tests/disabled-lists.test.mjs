// Every tests/disabled entry names a real file and test and states its kind, so no
// stale entry hides nothing and no mechanic test sits under another reason unstated.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DISABLED_LIST_PATHS, DisabledEntryName } from './run-node-lanes.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DISABLED_DIR = 'tests/disabled';
const LIST_SUFFIX = '.json';
const REGISTRY_PATH = 'tests/registry.json';
const KINDS_PATH = 'tests/fixtures/disabled-entry-kinds.json';
const BACKSLASH = '\\';
const OWNER_PENDING_KIND = 'ownerPending';

const readJson = path => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
const registryFiles = readJson(REGISTRY_PATH).files;
const allowedKinds = new Set(Object.keys(readJson(KINDS_PATH).kinds));
const listPaths = readdirSync(join(ROOT, DISABLED_DIR))
    .filter(name => name.endsWith(LIST_SUFFIX))
    .map(name => `${DISABLED_DIR}/${name}`)
    .sort();

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;
const TEMPLATE_SLOT = /\\\$\\\{[^}]*\\\}/g;
const ANY_TEXT = '.+';

// A registry name keeps a template literal's ${...} slots, so each slot matches any text.
function registryPattern(registryName)
{
    const escaped = registryName.replace(REGEX_SPECIAL, '\\$&');
    return new RegExp(`^${escaped.replace(TEMPLATE_SLOT, ANY_TEXT)}$`);
}

function isRegisteredTest(file, name)
{
    const names = Object.keys(registryFiles[file]?.tests || {});
    return names.some(registryName => registryPattern(registryName).test(name));
}

function namesWholeFile(name, file)
{
    return name.split(BACKSLASH).join('/') === file;
}

function entryProblems(file, entry)
{
    const name = DisabledEntryName(entry);
    const problems = [];
    if (typeof entry === 'string' || !allowedKinds.has(entry.kind))
    {
        problems.push(`${file} :: ${name} has no allowed kind`);
    }
    if (entry.kind === OWNER_PENDING_KIND && !entry.reason)
    {
        problems.push(`${file} :: ${name} is owner-pending without its own reason`);
    }
    if (!namesWholeFile(name, file) && !isRegisteredTest(file, name))
    {
        problems.push(`${file} :: ${name} is not a test of the file`);
    }
    return problems;
}

function listProblems(path)
{
    const problems = [];
    for (const [file, entries] of Object.entries(readJson(path).tests || {}))
    {
        if (!existsSync(join(ROOT, file)))
        {
            problems.push(`${file} does not exist`);
            continue;
        }
        for (const entry of entries)
        {
            problems.push(...entryProblems(file, entry));
        }
    }
    return problems;
}

test('the runner reads every disabled list in tests/disabled', () =>
{
    assert.deepEqual([...DISABLED_LIST_PATHS].sort(), listPaths);
});

for (const path of listPaths)
{
    test(`${path} names existing tests, each with an allowed kind`, () =>
    {
        assert.deepEqual(listProblems(path), []);
    });
}
