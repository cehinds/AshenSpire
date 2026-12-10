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
    NewerFeatureModelVersion,
    MigrationProblemCodes,
    StampFeatureModelVersions,
} from '../src/model/features/featureMigrations.js';
import { featureCatalog as shippedCatalog } from '../src/content/generated/featureCatalog.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRunState, deserializeRun, FEATURE_UPGRADES_KEY } from '../src/model/state.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { commitCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { createMemoryStorage, createSaveManager } from '../src/engine/save.js';
import { runKey } from '../src/engine/saveArchive.js';
import { ReactionCarrierProfile } from './helpers/reaction-carriers.mjs';
import { FixCoreStackPoolPoints, WARD_STATUS_ID } from '../src/model/fixCoreMechanics.js';

const SOURCE_DIR = fileURLToPath(new URL('../games/ashenspire/content/', import.meta.url));
const CASES = JSON.parse(readFileSync(
    new URL('./fixtures/feature-migration-cases.json', import.meta.url),
    'utf8',
));
const FEATURE_ID = CASES.featureId;
const VERSIONS_KEY = 'featureModelVersions';
const ERROR_NAME = 'FeatureMigrationError';
const MIGRATION_CODES = new Set(Object.values(MigrationProblemCodes));
const sourceFiles = LoadFeatureCatalog(SOURCE_DIR).files;
const RUN_SLOT_KEY = runKey();
const NEWER_STATE = 'newer';
const END_TURN = 'endTurn';
const PLAYER_PHASE = 'player';
const TURN_END_EVENT = 'playerTurnEnd';
const WARD_SOURCE = 'features/defense/ward.json';
const UPGRADE_FIELD = `${VERSIONS_KEY}.${FEATURE_ID}`;
const FIRST_MODEL_VERSION = 1;
// The saved fight pauses on a Reaction card; shipped Core cards carry none (owner, 2026-11-28).
const coreProfile = ReactionCarrierProfile(resolveGameProfile(CASES.fight.profileId).author);
const coreRegistries = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, coreProfile)),
    coreProfile,
);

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

// The Ward feature as it ships, read from its own source.
function shippedWard()
{
    return readSourceJson(WARD_SOURCE);
}

function shippedWardStamp()
{
    return {
        [FEATURE_ID]: shippedWard().modelVersion,
    };
}

// A synthetic next Ward version: the shipped steps plus `step` (the cases' test step) on top.
function nextWardVersion(step = CASES.wardVersionTwo.migrations[0])
{
    const ward = shippedWard();
    const nextVersion = ward.modelVersion + 1;
    const testStep = {
        ops: structuredClone(step.ops),
        from: ward.modelVersion,
        to: nextVersion,
    };
    return {
        modelVersion: nextVersion,
        migrations: [
            ...ward.migrations,
            testStep,
        ],
    };
}

// The stamp a catalog writes: only the features raised past their first version.
function raisedVersions(catalog)
{
    const versions = Object.entries(FeatureModelVersions(catalog));
    return Object.fromEntries(versions.filter(([, version]) => version > FIRST_MODEL_VERSION));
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
    StampFeatureModelVersions(run, today);
    assert.deepEqual(run[VERSIONS_KEY], raisedVersions(today));
    const unraised = buildCatalog(CASES.wardVersionOne).catalog;
    const unraisedVersions = Object.values(FeatureModelVersions(unraised));
    assert.ok(unraisedVersions.every(version => version === FIRST_MODEL_VERSION));
    StampFeatureModelVersions(run, unraised);
    assert.equal(Object.hasOwn(run, VERSIONS_KEY), false);
});

// A Core run in a fight with Ward stacks and a planted junk key on the player, saved today.
function savedWardFight()
{
    const {
        classId,
        seed,
        enemyIds,
        nodeId,
        encounterId,
    } = CASES.fight;
    const run = createRunState({
        registries: coreRegistries,
        seed,
        classId,
    });
    const combat = createRunCombat({
        registries: coreRegistries,
        run,
        rng: createRng(run.seed),
        enemyIds,
    });
    combat.player.statuses[FEATURE_ID] = {
        stacks: CASES.savedStacks,
    };
    commitCombatSnapshot({
        run,
        combat,
        nodeId,
        encounterId,
    });
    run.combatEntered.snapshot.player.statuses[FEATURE_ID][CASES.plantedField] = CASES.plantedJunk;
    const storage = createMemoryStorage();
    createSaveManager(storage).saveRun(run, combat.rng);
    return storage;
}

function savedBytes(storage)
{
    return storage.getItem(RUN_SLOT_KEY);
}

function upgradeNotes(manager)
{
    const entries = manager.runStatus().ledger?.entries ?? [];
    return entries.filter(entry => entry.field === UPGRADE_FIELD);
}

function playOneTurn(run, snapshot = run.combatEntered.snapshot)
{
    const combat = restoreCombatSnapshot({
        registries: coreRegistries,
        rng: createRng(run.seed, run.streamCounters),
        snapshot,
    });
    const phaseBefore = combat.phase;
    const wardHpBefore = FixCoreStackPoolPoints(
        combat,
        combat.player,
        WARD_STATUS_ID,
    );
    const { events } = dispatch(combat, {
        type: END_TURN,
    });
    return {
        phaseBefore,
        wardHpBefore,
        phaseAfter: combat.phase,
        eventTypes: events.map(event => event.type),
    };
}

test('a fight at the shipped Ward version steps to the next, plays and re-saves stamped', () =>
{
    const storage = savedWardFight();
    assert.deepEqual(JSON.parse(savedBytes(storage))[VERSIONS_KEY], shippedWardStamp());
    const nextWard = nextWardVersion();
    const { catalog } = buildCatalog(nextWard);
    const manager = createSaveManager(storage, {
        featureCatalog: catalog,
    });
    const loaded = manager.loadRun(coreRegistries);
    assert.ok(loaded, manager.runStatus().reason);
    const ward = loaded.combatEntered.snapshot.player.statuses[FEATURE_ID];
    assert.equal(ward.stacks, CASES.savedStacks);
    assert.equal(ward[CASES.addedField], CASES.addedDefault);
    assert.equal(Object.hasOwn(ward, CASES.plantedField), false);
    assert.equal(upgradeNotes(manager).length, 1);
    const {
        phaseBefore,
        phaseAfter,
        eventTypes,
    } = playOneTurn(loaded);
    assert.equal(phaseBefore, PLAYER_PHASE);
    assert.notEqual(phaseAfter, PLAYER_PHASE);
    assert.ok(eventTypes.includes(TURN_END_EVENT));
    manager.saveRun(loaded, createRng(loaded.seed, loaded.streamCounters));
    assert.deepEqual(JSON.parse(savedBytes(storage))[VERSIONS_KEY], {
        [FEATURE_ID]: nextWard.modelVersion,
    });
    const again = manager.loadRun(coreRegistries);
    assert.ok(again, manager.runStatus().reason);
    assert.deepEqual(upgradeNotes(manager), []);
    assert.deepEqual(again.combatEntered.snapshot.player.statuses[FEATURE_ID], ward);
});

test('a save from a build with a newer Ward is refused and its bytes stay in the slot', () =>
{
    const storage = savedWardFight();
    const stored = JSON.parse(savedBytes(storage));
    stored[VERSIONS_KEY] = {
        [FEATURE_ID]: CASES.newerVersion,
    };
    const bytes = JSON.stringify(stored);
    storage.setItem(RUN_SLOT_KEY, bytes);
    const { catalog } = buildCatalog(CASES.wardVersionTwo);
    const manager = createSaveManager(storage, {
        featureCatalog: catalog,
    });
    assert.equal(manager.loadRun(coreRegistries), null);
    assert.equal(manager.runStatus().state, NEWER_STATE);
    assert.ok(manager.runStatus().reason.includes(FEATURE_ID));
    assert.equal(savedBytes(storage), bytes);
    assert.equal(manager.slotSummary().newer, true);
    assert.equal(createSaveManager(savedWardFight()).slotSummary().newer, false);
});

test('with the shipped catalog a saved run round-trips with its version stamp unchanged', () =>
{
    const storage = savedWardFight();
    const first = JSON.parse(savedBytes(storage));
    const shippedStamp = raisedVersions(shippedCatalog);
    assert.deepEqual(first[VERSIONS_KEY], shippedStamp);
    const manager = createSaveManager(storage, {
        featureCatalog: shippedCatalog,
    });
    const loaded = manager.loadRun(coreRegistries);
    assert.ok(loaded, manager.runStatus().reason);
    assert.deepEqual(loaded[VERSIONS_KEY], shippedStamp);
    assert.deepEqual(upgradeNotes(manager), []);
    manager.saveRun(loaded, createRng(loaded.seed, loaded.streamCounters));
    const second = JSON.parse(savedBytes(storage));
    assert.deepEqual(second[VERSIONS_KEY], shippedStamp);
    assert.deepEqual(second.combatEntered, first.combatEntered);
});

test('a stamp for a feature this build no longer has is ignored', () =>
{
    const { catalog } = buildCatalog(CASES.wardVersionTwo);
    const run = runWithFight(wardHolder(CASES.savedStacks), {});
    run[VERSIONS_KEY] = {
        [FEATURE_ID]: CASES.wardVersionTwo.modelVersion,
        [CASES.removedFeatureId]: CASES.newerVersion,
    };
    assert.equal(NewerFeatureModelVersion(run, catalog), null);
    assert.deepEqual(MigrateRunFeatures(run, catalog), []);
    StampFeatureModelVersions(run, catalog);
    assert.equal(Object.hasOwn(run[VERSIONS_KEY], CASES.removedFeatureId), false);
});

test('a version stamp that is not a whole number of at least 1 is a malformed save', () =>
{
    const { catalog } = buildCatalog(CASES.wardVersionTwo);
    for (const badStamp of CASES.badStamps)
    {
        const run = runWithFight(wardHolder(CASES.savedStacks), {});
        run[VERSIONS_KEY] = {
            [FEATURE_ID]: badStamp,
        };
        assertMigrationError(
            () => MigrateRunFeatures(run, catalog),
            MigrationProblemCodes.badSavedStamp,
        );
    }
    const listStamp = runWithFight(wardHolder(CASES.savedStacks), {});
    listStamp[VERSIONS_KEY] = [];
    assertMigrationError(
        () => MigrateRunFeatures(listStamp, catalog),
        MigrationProblemCodes.badSavedStamp,
    );
});

test('the load door archives a run whose version stamp is malformed', () =>
{
    const storage = savedWardFight();
    const stored = JSON.parse(savedBytes(storage));
    stored[VERSIONS_KEY] = {
        [FEATURE_ID]: CASES.badStamps[0],
    };
    storage.setItem(RUN_SLOT_KEY, JSON.stringify(stored));
    const { catalog } = buildCatalog(CASES.wardVersionTwo);
    const manager = createSaveManager(storage, {
        featureCatalog: catalog,
    });
    assert.equal(manager.loadRun(coreRegistries), null);
    assert.equal(manager.runStatus().state, CASES.archivedState);
    assert.ok(manager.runStatus().reason.includes(FEATURE_ID));
});

test('a step never reads or writes through Object.prototype at load', () =>
{
    const { catalog } = buildCatalog(CASES.wardVersionTwo);
    const forced = structuredClone(catalog);
    forced.features[FEATURE_ID].migrations[0].ops = structuredClone(CASES.protoOps);
    const run = runWithFight(wardHolder(CASES.savedStacks), {});
    MigrateRunFeatures(run, forced);
    assert.equal(Object.hasOwn(Object.prototype, CASES.pollutedKey), false);
    assert.equal({}[CASES.pollutedKey], undefined);
    assert.equal(typeof Object.prototype.constructor.name, 'string');
});

test('a rename never overwrites a value already at its target', () =>
{
    const { catalog, problems } = buildCatalog(CASES.renameStep);
    assert.deepEqual(problems.filter(entry => MIGRATION_CODES.has(entry.code)), []);
    const run = runWithFight(CASES.renameTakenPlayer, {});
    assertMigrationError(
        () => MigrateRunFeatures(run, catalog),
        MigrationProblemCodes.renameTargetTaken,
    );
});

function deepFreeze(value)
{
    if (value !== null && typeof value === 'object')
    {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }
    return value;
}

// A real Core fight saved before Ward version 2, so with no version stamp.
// Its Ward rules are `ward`, or it has no ward key when `ward` is null.
function savedRunWithWard(ward)
{
    const run = JSON.parse(savedBytes(savedWardFight()));
    delete run[VERSIONS_KEY];
    const rules = run.combatEntered.snapshot.fixCoreRules;
    delete rules.ward;
    if (ward !== null)
    {
        rules.ward = structuredClone(ward);
    }
    return run;
}

// The Ward HP a migrated fight gives each saved stack: the Ward feature's own hpPerStack.
function expectedWardHp(snapshot)
{
    const { hpPerStack } = readSourceJson(WARD_SOURCE).values;
    return snapshot.player.statuses[FEATURE_ID].stacks * hpPerStack;
}

function wardOf(snapshot)
{
    return snapshot.fixCoreRules.ward;
}

// The migrated snapshot holds the case's ward, restores, gives its Ward HP and plays a turn.
function assertResumes(
    run,
    snapshot,
    entry,
)
{
    assert.deepEqual(
        wardOf(snapshot),
        entry.after,
        entry.name,
    );
    const expectedHp = expectedWardHp(snapshot);
    const {
        phaseBefore,
        wardHpBefore,
        eventTypes,
    } = playOneTurn(run, snapshot);
    assert.equal(
        wardHpBefore,
        expectedHp,
        entry.name,
    );
    assert.equal(
        phaseBefore,
        PLAYER_PHASE,
        entry.name,
    );
    assert.ok(eventTypes.includes(TURN_END_EVENT), entry.name);
}

test('a fight-scope step runs its ops in order and every migrated fight resumes with Ward HP', () =>
{
    const { catalog, problems } = buildCatalog();
    assert.deepEqual(problems.filter(entry => MIGRATION_CODES.has(entry.code)), []);
    deepFreeze(catalog);
    for (const entry of CASES.routingCases)
    {
        const run = savedRunWithWard(entry.ward);
        run.combatPendingOutcome = {
            snapshot: structuredClone(run.combatEntered.snapshot),
        };
        MigrateRunFeatures(run, catalog);
        const entered = run.combatEntered.snapshot;
        const pending = run.combatPendingOutcome.snapshot;
        for (const snapshot of [entered, pending])
        {
            assertResumes(
                run,
                snapshot,
                entry,
            );
        }
        assert.notEqual(
            wardOf(entered),
            wardOf(pending),
            entry.name,
        );
        assert.equal(
            Object.isFrozen(wardOf(entered)),
            false,
            entry.name,
        );
    }
});

test('a step with fighter scope never reaches the saved fight root', () =>
{
    const ward = shippedWard();
    const fighterSteps = {
        modelVersion: ward.modelVersion,
        migrations: ward.migrations.map(step => ({
            ...step,
            scope: CASES.fighterScope,
        })),
    };
    const { catalog } = buildCatalog(fighterSteps);
    const run = savedRunWithWard(CASES.routingCases[1].ward);
    const before = structuredClone(run.combatEntered.snapshot);
    MigrateRunFeatures(run, catalog);
    assert.deepEqual(run.combatEntered.snapshot, before);
});

test('a saved fight with old Ward routing steps up, plays a turn and re-saves stamped', () =>
{
    const storage = savedWardFight();
    const stored = JSON.parse(savedBytes(storage));
    delete stored[VERSIONS_KEY];
    wardOf(stored.combatEntered.snapshot).routing = CASES.oldRouting;
    storage.setItem(RUN_SLOT_KEY, JSON.stringify(stored));
    const { catalog } = buildCatalog();
    const manager = createSaveManager(storage, {
        featureCatalog: catalog,
    });
    const loaded = manager.loadRun(coreRegistries);
    assert.ok(loaded, manager.runStatus().reason);
    assert.equal(wardOf(loaded.combatEntered.snapshot).routing, CASES.newRouting);
    assert.equal(upgradeNotes(manager).length, 1);
    const { phaseBefore, eventTypes } = playOneTurn(loaded);
    assert.equal(phaseBefore, PLAYER_PHASE);
    assert.ok(eventTypes.includes(TURN_END_EVENT));
    manager.saveRun(loaded, createRng(loaded.seed, loaded.streamCounters));
    assert.deepEqual(JSON.parse(savedBytes(storage))[VERSIONS_KEY], shippedWardStamp());
});

test('a step that makes a malformed saved fighter valid runs before the shape check', () =>
{
    const storage = savedWardFight();
    const stored = JSON.parse(savedBytes(storage));
    stored.combatEntered.snapshot.player[CASES.shapeFixField] = CASES.shapeFixOldValue;
    storage.setItem(RUN_SLOT_KEY, JSON.stringify(stored));
    const { catalog } = buildCatalog(nextWardVersion(CASES.shapeFixStep));
    const manager = createSaveManager(storage, {
        featureCatalog: catalog,
    });
    const loaded = manager.loadRun(coreRegistries);
    assert.ok(loaded, manager.runStatus().reason);
    assert.equal(loaded.combatEntered.snapshot.player[CASES.shapeFixField], true);
    assert.equal(upgradeNotes(manager).length, 1);
    assert.equal(Object.hasOwn(loaded, FEATURE_UPGRADES_KEY), false);
    const { phaseBefore, eventTypes } = playOneTurn(loaded);
    assert.equal(phaseBefore, PLAYER_PHASE);
    assert.ok(eventTypes.includes(TURN_END_EVENT));
});

test('a planted upgrade list in a save is dropped and never reaches the ledger', () =>
{
    const storage = savedWardFight();
    const stored = JSON.parse(savedBytes(storage));
    stored[FEATURE_UPGRADES_KEY] = [
        {
            featureId: FEATURE_ID,
            from: 1,
            to: 2,
        },
    ];
    storage.setItem(RUN_SLOT_KEY, JSON.stringify(stored));
    const manager = createSaveManager(storage);
    const loaded = manager.loadRun(coreRegistries);
    assert.ok(loaded, manager.runStatus().reason);
    assert.equal(Object.hasOwn(loaded, FEATURE_UPGRADES_KEY), false);
    assert.equal(upgradeNotes(manager).length, 0);
});

test('a reader other than the load door never carries the upgrade list', () =>
{
    const storage = savedWardFight();
    const stored = JSON.parse(savedBytes(storage));
    stored.combatEntered.snapshot.player[CASES.shapeFixField] = CASES.shapeFixOldValue;
    const { catalog } = buildCatalog(nextWardVersion(CASES.shapeFixStep));
    const run = deserializeRun(
        JSON.stringify(stored),
        null,
        {
            featureCatalog: catalog,
        },
    );
    assert.equal(run.combatEntered.snapshot.player[CASES.shapeFixField], true);
    assert.equal(Object.hasOwn(run, FEATURE_UPGRADES_KEY), false);
});
