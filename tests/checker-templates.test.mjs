// tests/checker-templates.test.mjs — each checker template returns the results its cases expect.
// Cases live in tests/fixtures/checker-template-cases.json and read tiny fixture configs.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LookUpPath } from '../src/model/valuePath.js';
import { LoadConfigs } from './checkers/load.mjs';
import { DeriveProbe } from './checkers/probes/derive.mjs';
import { ComposeProbes, CreateProbeCaller, Probes } from './checkers/probes/index.mjs';
import { Templates } from './checkers/templates/index.mjs';
import TemplateConfig from './checkers/templates/templates.json' with { type: 'json' };
import { RepoRoot } from './helpers/checker-cases.mjs';

const CASES_PATH = fileURLToPath(
    new URL('./fixtures/checker-template-cases.json', import.meta.url),
);
const DERIVE_PATH = fileURLToPath(new URL('./checkers/probes/derive.mjs', import.meta.url));
const IMPORT_PATTERN = /from '([^']+)'/g;
const POSIX_SEPARATOR = '/';
const DERIVE_INPUT_KEYS = [
    'args',
    'files',
];
const TEXT_ENCODING = 'utf8';
const CASES = JSON.parse(readFileSync(CASES_PATH, TEXT_ENCODING));
const TEMPLATE_NAMES = Object.keys(Templates);

function runTemplate(templateCase)
{
    const configs = LoadConfigs(RepoRoot, CASES.configs);
    return Templates[templateCase.template]({
        configs,
        criteria: templateCase.criteria,
        root: RepoRoot,
        probes: CreateProbeCaller({
            configs,
            root: RepoRoot,
        }),
    });
}

for (const templateCase of CASES.cases)
{
    test(templateCase.name, () =>
    {
        const results = runTemplate(templateCase).map(result => [result.name, result.ok]);
        assert.deepEqual(results, templateCase.results);
    });
}

for (const errorCase of CASES.errors)
{
    test(`${errorCase.name} throws`, () =>
    {
        assert.throws(() => runTemplate(errorCase), error =>
        {
            assert.ok(error.message.includes(errorCase.errorIncludes), error.message);
            return true;
        });
    });
}

test('every template has at least one case', () =>
{
    const covered = new Set(CASES.cases.map(templateCase => templateCase.template));
    assert.deepEqual(TEMPLATE_NAMES.filter(name => !covered.has(name)), []);
});

test('a probe runs once per id and args in one suite run', () =>
{
    const { memo } = CASES;
    const calls = [];
    const probes = {
        [memo.probe]: ({ args }) =>
        {
            calls.push(args);
            return calls.length;
        },
    };
    const caller = CreateProbeCaller({
        configs: {},
        root: RepoRoot,
        probes,
    });
    const first = caller.Call(memo.probe, memo.sameArgs);
    assert.equal(caller.Call(memo.probe, structuredClone(memo.sameArgs)), first);
    caller.Call(memo.probe, memo.otherArgs);
    assert.deepEqual(calls, [memo.sameArgs, memo.otherArgs]);
});

// The test's derive probe reads one value at args.path from its one declared file.
function fixtureDerive(seen)
{
    const [path] = CASES.derive.reads;
    return DeriveProbe({
        reads: CASES.derive.reads,
        Derive: (input) =>
        {
            seen.push(input);
            return LookUpPath(input.files[path], input.args.path).value;
        },
    });
}

function runWithDerive(templateCase, seen)
{
    const configs = LoadConfigs(RepoRoot, CASES.configs);
    const probes = {
        ...Probes,
        [CASES.derive.probe]: fixtureDerive(seen),
    };
    return Templates[templateCase.template]({
        configs,
        criteria: templateCase.criteria,
        root: RepoRoot,
        probes: CreateProbeCaller({
            configs,
            root: RepoRoot,
            probes,
        }),
    });
}

test('valuesMatch takes an expected value derived from declared JSON only', () =>
{
    const seen = [];
    const derived = CASES.derive.case;
    const results = runWithDerive(derived, seen).map(result => [result.name, result.ok]);
    assert.deepEqual(results, derived.results);
    for (const input of seen)
    {
        assert.deepEqual(Object.keys(input).sort(), DERIVE_INPUT_KEYS);
        assert.deepEqual(Object.keys(input.files), CASES.derive.reads);
    }
});

test('the derive probes import nothing from the game or engine', () =>
{
    const imports = [...readFileSync(DERIVE_PATH, TEXT_ENCODING).matchAll(IMPORT_PATTERN)]
        .map(match => relative(RepoRoot, resolve(dirname(DERIVE_PATH), match[1])))
        .map(path => path.split(sep).join(POSIX_SEPARATOR));
    const forbidden = TemplateConfig.probes.deriveForbiddenImports;
    const bad = imports.filter(path => forbidden.some(prefix => path.startsWith(prefix)));
    assert.deepEqual(bad, []);
});

test('a probe id registered twice fails, and the registry is frozen', () =>
{
    const byKind = {};
    for (const [kind, name] of CASES.duplicateIds)
    {
        byKind[kind] = {
            ...byKind[kind],
            [name]: () => name,
        };
    }
    assert.throws(() => ComposeProbes(byKind), /registered twice/u);
    assert.ok(Object.isFrozen(Probes));
});
