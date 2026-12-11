// Content validation skips the validators of a feature that is off, and the stock game, with every
// feature on, validates exactly as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import {
    GATEABLE_VALIDATOR_IDS,
    validateContent,
} from '../src/model/validate.js';
import { WithFeatureSwitched } from '../engine/core/features/featureState.js';
import { GatedValidatorIds } from '../engine/core/features/featureGraph.js';
import {
    RAW_REGISTRY,
    ReadJson,
    REGISTRY,
    realGame,
    WORDS,
} from './helpers/gameFeaturesFixture.mjs';

const { ids, keys, expect } = WORDS;
const { plants } = ReadJson(WORDS.paths.plants);
const game = realGame();

function withValueAt(bundle, path, value)
{
    const steps = path.split(WORDS.dot);
    const last = steps.pop();
    const copy = { ...bundle };
    let cursor = copy;
    for (const step of steps)
    {
        cursor[step] = { ...cursor[step] };
        cursor = cursor[step];
    }
    cursor[last] = value;

    return copy;
}

function errorPaths(bundle, gameFile)
{
    const options = {
        game: gameFile,
        featureRegistry: RAW_REGISTRY,
    };

    return validateContent(bundle, options).errors.map((error) =>
    {
        return error[keys.path];
    });
}

test(WORDS.titles.validation1, () =>
{
    const options = {
        game,
        featureRegistry: RAW_REGISTRY,
    };
    assert.deepEqual(
        validateContent(contentBundle, options).errors,
        validateContent(contentBundle).errors,
    );
});

test(WORDS.titles.validation2, () =>
{
    const listed = REGISTRY.features.flatMap((feature) =>
    {
        return feature.validators;
    });
    assert.deepEqual([...listed].sort(), [...GATEABLE_VALIDATOR_IDS].sort());
});

test(WORDS.titles.validation3, () =>
{
    const switchable = REGISTRY.features.filter((entry) =>
    {
        return !entry.locked && entry.id !== ids.title;
    });
    for (const feature of switchable)
    {
        const off = WithFeatureSwitched(REGISTRY, game, feature.id, false);
        assert.deepEqual(errorPaths(contentBundle, off), [], feature.id);
    }
});

test(WORDS.titles.validation4, () =>
{
    const off = WithFeatureSwitched(REGISTRY, game, ids.map, false);
    assert.deepEqual(GatedValidatorIds(REGISTRY, off).sort(), expect.mapGatedValidators);
});

test(WORDS.titles.validation5, () =>
{
    for (const plant of plants)
    {
        const bundle = withValueAt(contentBundle, plant.set, plant.value);
        assert.ok(errorPaths(bundle, game).includes(plant.errorPath), plant.feature);
        const off = WithFeatureSwitched(REGISTRY, game, plant.feature, false);
        assert.ok(!errorPaths(bundle, off).includes(plant.errorPath), plant.feature);
    }
});

test(WORDS.titles.validation6, () =>
{
    const bad = {
        ...game,
        [keys.features]: {
            [keys.enabled]: {
                [ids.notAFeature]: false,
                [ids.combat]: false,
            },
        },
    };
    const paths = errorPaths(contentBundle, bad);
    for (const path of expect.unknownProblemPaths)
    {
        assert.ok(paths.includes(path), path);
    }
});

test(WORDS.titles.validation7, () =>
{
    const off = WithFeatureSwitched(REGISTRY, game, ids.title, false);
    assert.deepEqual(errorPaths(contentBundle, off), [expect.entryProblemPath]);
});
