// Every tests/disabled entry names a real file and test and states its kind, so no
// stale entry hides nothing and no mechanic test sits under another reason unstated.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    DISABLED_LIST_PATHS,
    DisabledEntryName,
    EscapeRegex,
    NamesWholeFile,
} from './run-node-lanes.mjs';
import { ReadRepoJson, ReadTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE_NAME = 'disabled-lists.json';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const settings = ReadTestFixture(FIXTURE_NAME);
const registryFiles = ReadRepoJson(settings.registryPath).files;
const allowedKinds = new Set(Object.keys(ReadRepoJson(settings.kindsPath).kinds));
const templateSlot = new RegExp(settings.templateSlot, settings.templateSlotFlags);
const listPaths = readdirSync(join(ROOT, settings.disabledDir))
    .filter(name => name.endsWith(settings.listSuffix))
    .map(name => `${settings.disabledDir}/${name}`)
    .sort();

// A registry name keeps a template literal's ${...} slots, so each slot matches any text.
function registryPattern(registryName)
{
    const escaped = EscapeRegex(registryName);
    return new RegExp(`^${escaped.replace(templateSlot, settings.anyText)}$`);
}

function isRegisteredTest(file, name)
{
    const names = Object.keys(registryFiles[file]?.tests || {});
    return names.some(registryName => registryPattern(registryName).test(name));
}

function entryProblems(file, entry)
{
    const name = DisabledEntryName(entry);
    const problems = [];
    if (typeof entry === 'string' || !allowedKinds.has(entry.kind))
    {
        problems.push(`${file} :: ${name} has no allowed kind`);
    }
    if (entry.kind === settings.ownReasonKind && !entry.reason)
    {
        problems.push(`${file} :: ${name} is owner-pending without its own reason`);
    }
    if (!NamesWholeFile(name, file) && !isRegisteredTest(file, name))
    {
        problems.push(`${file} :: ${name} is not a test of the file`);
    }
    return problems;
}

function listProblems(path)
{
    const problems = [];
    for (const [file, entries] of Object.entries(ReadRepoJson(path).tests || {}))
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
