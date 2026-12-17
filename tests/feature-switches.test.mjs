// A feature switched off in its file turns off its status and the damage stages its rules run;
// features that require it go off with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoadFeatureCatalog } from '../tools/lib/featureSources.mjs';
import { BuildFeatureCatalog } from '../src/model/features/featureCatalog.js';
import {
    SwitchedOffDamageStages,
    SwitchedOffStatusIds,
} from '../src/model/features/featureValues.js';

const SOURCE_DIR = fileURLToPath(new URL('../games/ashenspire/content/', import.meta.url));
const ENGINE_DIR = fileURLToPath(new URL('../src/engine/', import.meta.url));
const loaded = LoadFeatureCatalog(SOURCE_DIR);

function readSourceJson(relativePath)
{
    return JSON.parse(readFileSync(join(SOURCE_DIR, relativePath), 'utf8'));
}

function catalogWithOff(featureId)
{
    return BuildFeatureCatalog({
        parent: readSourceJson('features/features.json'),
        templates: readSourceJson('features/templates.json'),
        methods: readSourceJson('features/methods.json'),
        features: loaded.files.map(path =>
        {
            const feature = readSourceJson(path);
            return feature.id === featureId
                ? {
                    ...feature,
                    enabled: false,
                }
                : feature;
        }),
    }).catalog;
}

test('the shipped switches: Poise is off through the profile, so no status is gated', () =>
{
    assert.equal(SwitchedOffStatusIds().size, 0);
    assert.equal(SwitchedOffDamageStages().size, 0);
});

test('Ward off stops the Ward status and its damage stage', () =>
{
    const catalog = catalogWithOff('ward');
    assert.ok(SwitchedOffStatusIds(catalog).has('ward'));
    assert.ok(SwitchedOffDamageStages(catalog).has('wardHp'));
    assert.ok(!SwitchedOffDamageStages(catalog).has('block'));
});

test('Staggered off in its own file stops only Staggered', () =>
{
    const catalog = catalogWithOff('staggered');
    assert.ok(SwitchedOffStatusIds(catalog).has('staggered'));
    assert.ok(!SwitchedOffStatusIds(catalog).has('barrier'));
});

test('a requirement switched by the profile leaves the decision to each fight', () =>
{
    const catalog = catalogWithOff('poise');
    const statuses = SwitchedOffStatusIds(catalog);
    assert.ok(!statuses.has('barrier'));
    assert.ok(!statuses.has('staggered'));
    assert.ok(!SwitchedOffDamageStages(catalog).has('stancePoise'));
});

// The engine asks the catalog: applying a status and running a damage stage both check the sets.
test('the status and damage-stage gates are wired into the engine', () =>
{
    const statusesSource = readFileSync(join(ENGINE_DIR, 'statuses.js'), 'utf8');
    const combatSource = readFileSync(join(ENGINE_DIR, 'gameProfileCombat.js'), 'utf8');
    assert.match(statusesSource, /SWITCHED_OFF_STATUSES\.has\(statusId\)/);
    assert.match(combatSource, /!SWITCHED_OFF_STAGES\.has\(stageId\)/);
});
