// tests/checker-templates.test.mjs — each checker template returns the results its cases expect.
// Cases live in tests/fixtures/checker-template-cases.json and read tiny fixture configs.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LoadConfigs } from './checkers/load.mjs';
import { ComposeProbes, CreateProbeCaller, Probes } from './checkers/probes/index.mjs';
import { Templates } from './checkers/templates/index.mjs';
import { RepoRoot } from './helpers/checker-cases.mjs';

const CASES_PATH = fileURLToPath(
    new URL('./fixtures/checker-template-cases.json', import.meta.url),
);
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
