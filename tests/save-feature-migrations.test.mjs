// Feature save migrations: a feature's steps upgrade the fighters of a saved fight, the catalog
// refuses a broken step list, and a save from a newer build or with no step is refused by name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoadFeatureCatalog } from '../tools/lib/featureSources.mjs';
import { BuildFeatureCatalog } from '../src/model/features/featureCatalog.js';
import {
    FeatureModelVersions,
    MigrateRunFeatures,
    MigrationProblemCodes,
    StampFeatureModelVersions,
} from '../src/model/features/featureMigrations.js';

const SOURCE_DIR = fileURLToPath(new URL('../content/source/', import.meta.url));
const CASES = JSON.parse(readFileSync(
    new URL('./fixtures/feature-migration-cases.json', import.meta.url),
    'utf8',
));
const FEATURE_ID = CASES.featureId;
const VERSIONS_KEY = 'featureModelVersions';
const ERROR_NAME = 'FeatureMigrationError';
const MIGRATION_CODES = new Set(Object.values(MigrationProblemCodes));
const sourceFiles = LoadFeatureCatalog(SOURCE_DIR).files;

function readSourceJson(relativePath)
{
    return JSON.parse(readFileSync(join(SOURCE_DIR, relativePath), 'utf8'));
}

// The catalog built from the shipped sources, with `override` laid over the feature under test.
function buildCatalog(override = {})
{
    const features = sourceFiles.map(path =>
    {
        const feature = readSourceJson(path);
        return feature.id === FEATURE_ID
            ? {
                ...feature,
                ...structuredClone(override),
            }
            : feature;
    });
    return BuildFeatureCatalog({
        parent: readSourceJson('features/features.json'),
        templates: readSourceJson('features/templates.json'),
        methods: readSourceJson('features/methods.json'),
        features,
    });
}

function runWithFight(player, enemy)
{
    return {
        combatEntered: {
            snapshot: {
                player: structuredClone(player),
                enemies: [
                    structuredClone(enemy),
                ],
            },
        },
    };
}

function wardHolder(stacks)
{
    return {
        statuses: {
            [FEATURE_ID]: {
                stacks,
            },
        },
    };
}

function assertMigrationError(action, code)
{
    assert.throws(action, error =>
    {
        assert.equal(error.name, ERROR_NAME);
        assert.equal(error.code, code);
        assert.ok(error.message.length > 0);
        return true;
    });
}

test('each op runs on the fighters that hold the field and leaves the others alone', () =>
{
    const { catalog, problems } = buildCatalog(CASES.allOps);
    assert.deepEqual(problems.filter(entry => MIGRATION_CODES.has(entry.code)), []);
    const run = runWithFight(CASES.allOpsPlayerBefore, CASES.allOpsEnemyBefore);
    const applied = MigrateRunFeatures(run, catalog);
    assert.deepEqual(applied, [
        {
            featureId: FEATURE_ID,
            from: 1,
            to: CASES.allOps.modelVersion,
        },
    ]);
    assert.deepEqual(run.combatEntered.snapshot.player, CASES.allOpsPlayerAfter);
    assert.deepEqual(run.combatEntered.snapshot.enemies[0], CASES.allOpsEnemyAfter);
});

test('the catalog names each broken step list', () =>
{
    for (const entry of CASES.problemCases)
    {
        const override = {
            modelVersion: entry.modelVersion,
            migrations: entry.migrations,
        };
        const codes = buildCatalog(override).problems
            .map(problem => problem.code)
            .filter(code => MIGRATION_CODES.has(code));
        assert.deepEqual(
            codes,
            entry.codes,
            entry.name,
        );
    }
});

test('a saved version newer than this build is refused by name', () =>
{
    const { catalog } = buildCatalog(CASES.wardVersionTwo);
    const run = runWithFight(wardHolder(CASES.savedStacks), {});
    run[VERSIONS_KEY] = {
        [FEATURE_ID]: CASES.newerVersion,
    };
    const before = structuredClone(run);
    assertMigrationError(
        () => MigrateRunFeatures(run, catalog),
        MigrationProblemCodes.savedVersionNewer,
    );
    assert.deepEqual(run, before);
});

test('a version with no step is refused by name', () =>
{
    const override = {
        modelVersion: CASES.wardVersionTwo.modelVersion,
        migrations: [],
    };
    const { catalog } = buildCatalog(override);
    const run = runWithFight(wardHolder(CASES.savedStacks), {});
    assertMigrationError(
        () => MigrateRunFeatures(run, catalog),
        MigrationProblemCodes.missingMigrationStep,
    );
});

test('a stepped field that does not fit the current model is refused by name', () =>
{
    const { catalog } = buildCatalog(CASES.wardVersionTwo);
    const run = runWithFight(wardHolder(CASES.badStacks), {});
    assertMigrationError(
        () => MigrateRunFeatures(run, catalog),
        MigrationProblemCodes.badSavedValue,
    );
});

test('the stamp names only raised versions and stepping again is a no-op', () =>
{
    const { catalog } = buildCatalog(CASES.wardVersionTwo);
    const run = runWithFight(wardHolder(CASES.savedStacks), {});
    MigrateRunFeatures(run, catalog);
    StampFeatureModelVersions(run, catalog);
    assert.deepEqual(run[VERSIONS_KEY], {
        [FEATURE_ID]: CASES.wardVersionTwo.modelVersion,
    });
    const stepped = structuredClone(run);
    assert.deepEqual(MigrateRunFeatures(run, catalog), []);
    assert.deepEqual(run, stepped);
    const today = buildCatalog().catalog;
    assert.ok(Object.values(FeatureModelVersions(today)).every(version => version === 1));
    StampFeatureModelVersions(run, today);
    assert.equal(Object.hasOwn(run, VERSIONS_KEY), false);
});
