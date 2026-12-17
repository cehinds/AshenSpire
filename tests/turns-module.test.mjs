// tests/turns-module.test.mjs - the turns module: turn policy settings for runtime.time turns.
// Paths and names are tests/fixtures/turns-module.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/turns-module.json' with { type: 'json' };
import switchFiles from '../engine/core/switches/switchFiles.json' with { type: 'json' };
import { LoadSwitches } from '../engine/core/switches/switches.js';
import { validateGameSchema } from '../engine/kernel/gameConfig.js';
import { gameProfileCatalog } from '../src/content/generated/gameProfiles.js';

const NAME = fixture.testName;
const REPO_ROOT = fileURLToPath(new URL(fixture.repoRootFromTests, import.meta.url));

function readJson(path)
{
    const text = readFileSync(join(REPO_ROOT, path), fixture.fileEncoding);

    return JSON.parse(text);
}

function readOptionalJson(path)
{
    try
    {
        return readJson(path);
    }
    catch
    {
        return undefined;
    }
}

const MANIFEST = readJson(fixture.moduleFolder + fixture.manifestFile);

function moduleFile(name)
{
    return readJson(fixture.moduleFolder + name);
}

test(NAME.manifest, () =>
{
    validateGameSchema(
        MANIFEST,
        readJson(fixture.moduleSchemaPath),
    );
});

test(NAME.defaults, () =>
{
    validateGameSchema(
        moduleFile(MANIFEST.defaults),
        moduleFile(MANIFEST.settingsSchema),
    );
});

test(NAME.foundation, () =>
{
    const defaults = moduleFile(MANIFEST.defaults);
    const descriptor = readJson(fixture.kernelPath)[fixture.kernelFoundationKey];
    const profileFoundation = gameProfileCatalog.foundation;

    fixture.extractedKeys.forEach((key) =>
    {
        assert.equal(
            Object.hasOwn(descriptor, key),
            false,
            key,
        );
        assert.deepEqual(
            profileFoundation[key],
            defaults[key],
            key,
        );
    });
});

test(NAME.turnGame, async () =>
{
    for (const environment of switchFiles.environments)
    {
        const switches = await LoadSwitches(
            fixture.game,
            environment,
            readOptionalJson,
        );

        assert.equal(
            switches[fixture.timeSwitch],
            fixture.turnsValue,
            environment,
        );
    }
});
