// Content validation skips the validators of a feature that is off, and the stock game, with every
// feature on, validates exactly as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import {
    GATEABLE_VALIDATOR_IDS,
    validateContent,
} from '../src/model/validate.js';
import { WithFeatureSwitched } from '../engine/core/features/featureState.js';
import { GatedValidatorIds } from '../engine/core/features/featureGraph.js';
import {
    RAW_REGISTRY,
    REGISTRY,
    realGame,
} from './helpers/gameFeaturesFixture.mjs';

const PLANTS_URL = new URL('./fixtures/game-features/validation-plants.json', import.meta.url);
const PATH_SEPARATOR = '.';
const ENTRY_FEATURE_ID = 'title';
const ENTRY_PROBLEM_PATH = 'game.features.entry';
const { plants } = JSON.parse(readFileSync(PLANTS_URL, 'utf8'));
const game = realGame();

function withValueAt(bundle, path, value)
{
    const keys = path.split(PATH_SEPARATOR);
    const last = keys.pop();
    const copy = { ...bundle };
    let cursor = copy;
    for (const key of keys)
    {
        cursor[key] = { ...cursor[key] };
        cursor = cursor[key];
    }
    cursor[last] = value;

    return copy;
}

function errorPaths(bundle, gameFile)
{
    return validateContent(bundle, { game: gameFile, featureRegistry: RAW_REGISTRY }).errors.map((error) =>
    {
        return error.path;
    });
}

test('the stock game file validates the same with and without the game file', () =>
{
    assert.deepEqual(
        validateContent(contentBundle, { game, featureRegistry: RAW_REGISTRY }).errors,
        validateContent(contentBundle).errors,
    );
});

test('every validator a feature lists is one validation can gate', () =>
{
    const listed = REGISTRY.features.flatMap((feature) =>
    {
        return feature.validators;
    });
    assert.deepEqual([...listed].sort(), [...GATEABLE_VALIDATOR_IDS].sort());
});

test('each feature that is off leaves stock content valid', () =>
{
    const switchable = REGISTRY.features.filter((entry) =>
    {
        return !entry.locked && entry.id !== ENTRY_FEATURE_ID;
    });
    for (const feature of switchable)
    {
        const off = WithFeatureSwitched(REGISTRY, game, feature.id, false);
        assert.deepEqual(errorPaths(contentBundle, off), [], feature.id);
    }
});

test('a feature that is off gates exactly its validators', () =>
{
    const off = WithFeatureSwitched(REGISTRY, game, 'map', false);
    assert.deepEqual(GatedValidatorIds(REGISTRY, off).sort(), [
        'mapBalanceProblems',
        'questProblems',
        'seatProblems',
    ]);
});

test('a planted bad value shows while its feature is on and is skipped while it is off', () =>
{
    for (const plant of plants)
    {
        const bundle = withValueAt(contentBundle, plant.set, plant.value);
        assert.ok(errorPaths(bundle, game).includes(plant.errorPath), `${plant.feature} on`);
        const off = WithFeatureSwitched(REGISTRY, game, plant.feature, false);
        assert.ok(!errorPaths(bundle, off).includes(plant.errorPath), `${plant.feature} off`);
    }
});

test('a feature switch that names no feature is a validation problem', () =>
{
    const bad = {
        ...game,
        features: { enabled: { notAFeature: false, combat: false } },
    };
    const paths = errorPaths(contentBundle, bad);
    assert.ok(paths.includes('game.features.enabled.notAFeature'));
    assert.ok(paths.includes('game.features.enabled.combat'));
});

test('a game whose opening scene is off is a validation problem', () =>
{
    const off = WithFeatureSwitched(REGISTRY, game, ENTRY_FEATURE_ID, false);
    assert.deepEqual(errorPaths(contentBundle, off), [ENTRY_PROBLEM_PATH]);
});
