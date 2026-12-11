// The progression.perLevelGrowth switch: off reads every per-level term as zero for players
// and enemies. Cases are in tests/fixtures/per-level-growth.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import spec from './fixtures/per-level-growth.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { applyGameProfileToContent, resolveGameProfile } from '../src/model/gameProfile.js';
import { statRowValue } from '../src/model/derivedStats.js';
import { characterSettings, enemyPools } from '../engine/kernel/gameConfig.js';

function profileWith(modules)
{
    return resolveGameProfile({
        formatVersion: 1,
        core: spec.core,
        modules,
    });
}

function registriesFor(modules)
{
    const profile = profileWith(modules);
    return createRegistries(applyGameProfileToContent(contentBundle, profile));
}

function rowValues(registries, level)
{
    return spec.playerRows.map((id) => statRowValue(
        registries.derivedStatRules.rules[id],
        {
            attributes: spec.attributes,
            level,
            statId: id,
            lenientAttributes: true,
        },
    ).value);
}

test(spec.names.playerOff, () =>
{
    const registries = registriesFor(spec.offModules);
    assert.deepEqual(rowValues(registries, spec.playerLevel), rowValues(registries, spec.baseLevel));
});

test(spec.names.playerOn, () =>
{
    const registries = registriesFor(spec.onModules);
    const grown = rowValues(registries, spec.playerLevel).reduce((sum, value) => sum + value, 0);
    const flat = rowValues(registries, spec.baseLevel).reduce((sum, value) => sum + value, 0);
    assert.ok(grown > flat);
});

test(spec.names.enemyOff, () =>
{
    const modules = profileWith(spec.offModules).modules;
    const settings = characterSettings(modules);
    const row = {
        ...spec.enemyRow,
        resolvedAttributes: spec.attributes,
    };
    const atLevel = (level) => enemyPools(row, settings, level);
    assert.deepEqual(atLevel(spec.enemyLevel), atLevel(spec.baseLevel));
    const scaling = registriesFor(spec.offModules).balance.levels.enemyScaling;
    spec.scalingStats.forEach((stat) => assert.equal(scaling[stat].perLevel, 0, stat));
});

test(spec.names.keepsValues, () =>
{
    const kept = contentBundle.balance.levels.enemyScaling;
    assert.ok(spec.scalingStats.some((stat) => kept[stat].perLevel !== 0));
});
