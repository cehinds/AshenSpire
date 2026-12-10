// tests/mg-switches.test.mjs - the switch loader: schema keys, layer merge, rejects, file loading.
// Every case is data in tests/fixtures/mg-switches.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cases from './fixtures/mg-switches.json' with { type: 'json' };
import schema from '../engine/contracts/switches.schema.json' with { type: 'json' };
import switchFiles from '../engine/core/switches/switchFiles.json' with { type: 'json' };
import { MergeSettings } from '../engine/core/settings/merge.js';
import {
    LegacySwitches,
    LoadSwitches,
    ResolveSwitches,
    SwitchKeys,
} from '../engine/core/switches/switches.js';
import { MergeSettings as StudioMergeSettings } from
    '../tools/score-studio/studio/workspace/settings/appSettings.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...cases.repoRootFromTests,
);
const SCOPES = Object.values(cases.scopes);

function caseName(template, name)
{
    return template.replaceAll(
        cases.nameToken,
        name,
    );
}

function readRepoJson(path)
{
    const absolute = join(
        ROOT,
        path,
    );

    return existsSync(absolute)
        ? JSON.parse(readFileSync(absolute, cases.fileEncoding))
        : undefined;
}

function assertSubset(actual, expected)
{
    Object.entries(expected).forEach(([key, value]) =>
    {
        assert.equal(
            actual[key],
            value,
            key,
        );
    });
}

test(cases.testName.everyKeyDescribed, () =>
{
    const scoped = SCOPES.flatMap((scope) =>
    {
        return SwitchKeys(scope);
    });

    assert.equal(
        scoped.length,
        Object.keys(schema.properties).length,
    );
    scoped.forEach((entry) =>
    {
        assert.ok(entry.values.includes(entry.legacy), entry.key);
        assert.ok(entry.implemented.includes(entry.legacy), entry.key);
        assert.ok(entry.story, entry.key);
        assert.ok(entry.note, entry.key);
    });
});

cases.layerCases.forEach((layerCase) =>
{
    test(caseName(cases.testName.layerCase, layerCase.name), () =>
    {
        const resolved = ResolveSwitches(
            layerCase.layers,
            cases.scopes.game,
        );

        assertSubset(resolved, layerCase.expect);
        (layerCase.absent ?? []).forEach((key) =>
        {
            assert.ok(!(key in resolved), key);
        });
    });
});

cases.rejectCases.forEach((rejectCase) =>
{
    test(caseName(cases.testName.rejectCase, rejectCase.name), () =>
    {
        assert.throws(
            () =>
            {
                ResolveSwitches(
                    rejectCase.layers,
                    cases.scopes.game,
                );
            },
            (error) =>
            {
                return error.message.includes(rejectCase.error);
            },
        );
    });
});

test(cases.testName.frozen, () =>
{
    assert.ok(Object.isFrozen(LegacySwitches(cases.scopes.game)));
    assert.ok(Object.isFrozen(ResolveSwitches([], cases.scopes.game)));
});

test(cases.testName.loadReadsBoth, async () =>
{
    const { loadCase } = cases;
    const loaded = await LoadSwitches(
        cases.gameId,
        loadCase.environment,
        (path) =>
        {
            return loadCase.files[path];
        },
    );

    assertSubset(loaded, loadCase.expect);
});

test(cases.testName.shippedLoad, async () =>
{
    const legacyKeys = Object.keys(LegacySwitches(cases.scopes.game)).sort();

    for (const environment of switchFiles.environments)
    {
        const loaded = await LoadSwitches(
            cases.gameId,
            environment,
            readRepoJson,
        );

        assert.deepEqual(
            Object.keys(loaded).sort(),
            legacyKeys,
        );
    }
});

test(cases.testName.badEnvironment, async () =>
{
    await assert.rejects(LoadSwitches(
        cases.gameId,
        cases.badEnvironment,
        readRepoJson,
    ));
});

test(cases.testName.badScope, () =>
{
    assert.throws(() =>
    {
        SwitchKeys(cases.badScope);
    });
});

test(cases.testName.studioMerge, () =>
{
    assert.equal(
        StudioMergeSettings,
        MergeSettings,
    );
});
