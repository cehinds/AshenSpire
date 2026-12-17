// tests/enemy-progression-cr.test.mjs — Milestone 3 verification:
// Unified Enemy Progression (Floor/Step vs CR Budget), Enemy CR Breakdown + Manual Override,
// Boss Lock Protection during Batch Auto-Adjust, Difficulty Curve, and Live Combat Scaling.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    AutoAdjustEncounter,
    BatchRebalanceEncounters,
    BuildDifficultyCurve,
    ComputeEnemyCR,
    DEFAULT_AUTO_ADJUST_CLAMPS,
    DEFAULT_CR_BUDGETS,
    DEFAULT_CR_FORMULA,
    EvaluateEncounterCR,
    IsEncounterLocked,
    PROGRESSION_MODES,
} from '../src/model/enemyCR.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import * as Profile from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { createRng } from '../src/engine/rng.js';
import { CalibrateDifficultyCurveWithCombat } from '../src/engine/crCalibration.js';
import { ReadAuthoredSetting } from '../tools/lib/gameSettings.mjs';

function buildRegistries(levelsOverride = null)
{
    const profile = Profile.resolveGameProfile('default');
    const bundle = levelsOverride
        ? {
            ...contentBundle,
            balance: { ...contentBundle.balance, levels: levelsOverride },
        }
        : contentBundle;
    return Profile.bindGameProfileRegistries(
        createRegistries(Profile.applyGameProfileToContent(bundle, profile)),
        profile,
    );
}

test('Milestone 3: balanceLevels.json has zero inert flags and declares both progression modes', () =>
{
    assert.deepEqual(PROGRESSION_MODES, ['floorStep', 'crBudget']);
    assert.ok(DEFAULT_CR_FORMULA.hpWeight > 0);
    assert.ok(DEFAULT_CR_BUDGETS.act1.normal.target > 0);
    assert.ok(DEFAULT_AUTO_ADJUST_CLAMPS.maxHpMult > 1);
    const raw = JSON.stringify(ReadAuthoredSetting('balanceLevels'), null, 2);
    assert.ok(!raw.includes('"inert": true'), 'balanceLevels must no longer contain inert markers');
});

test('Milestone 3: ComputeEnemyCR produces full breakdown and respects manual CR override', () =>
{
    const registries = buildRegistries();
    const soldier = registries.enemies.get('wanderingSoldier');
    const autoCr = ComputeEnemyCR(soldier, { level: 1, crConfig: registries.balance.levels });
    assert.ok(autoCr.cr > 0);
    assert.equal(autoCr.manualOverride, null);
    assert.ok(autoCr.breakdown.length >= 6);
    assert.ok(autoCr.breakdown.some(p => p.key === 'hp' && p.contribution > 0));

    const overridden = ComputeEnemyCR(soldier, {
        level: 1,
        crConfig: { ...registries.balance.levels, overrides: { wanderingSoldier: 77 } },
    });
    assert.equal(overridden.cr, 77);
    assert.equal(overridden.manualOverride, 77);
});

test('Milestone 3: BatchRebalanceEncounters protects locked Bosses while auto-adjusting unlocked fights', () =>
{
    const registries = buildRegistries();
    const enemiesMap = new Map(registries.enemies.all().map(e => [e.id, e]));
    const encounters = registries.encounters.all();
    const bossEnc = encounters.find(e => e.pool === 'boss');
    const normalEnc = encounters.find(e => e.pool === 'normal');
    assert.ok(bossEnc && normalEnc);
    assert.equal(IsEncounterLocked(bossEnc, registries.balance.levels), true, 'Boss encounters lock by default');
    assert.equal(IsEncounterLocked(normalEnc, registries.balance.levels), false, 'Normal encounters start unlocked');

    const report = BatchRebalanceEncounters([bossEnc, normalEnc], enemiesMap, {
        crConfig: registries.balance.levels,
    });
    assert.equal(report.lockedCount, 1);
    assert.equal(report.adjustedCount, 1);
    assert.equal(report.results[0].skipped, true);
    assert.equal(report.results[0].reason, 'locked');
    assert.equal(report.results[1].skipped, false);
    assert.ok(report.nextAdjustments[normalEnc.id], 'Unlocked encounter receives auto-adjust entry');
    assert.equal(report.nextAdjustments[bossEnc.id], undefined, 'Locked boss is never mutated');
});

test('Milestone 3: toggling Floor/Step vs CR Budget mode scales enemy HP in live combat', () =>
{
    const regFloor = buildRegistries({
        ...structuredClone(contentBundle.balance.levels),
        mode: 'floorStep',
    });
    const enc = regFloor.encounters.all().find(e => e.pool === 'normal');
    const runA = createRunState({ registries: regFloor, classId: 'reaver', seed: 42 });
    const combatA = createRunCombat({
        registries: regFloor,
        run: runA,
        rng: createRng(42),
        enemyIds: enc.enemies,
        encounter: enc,
    });

    const regCR = buildRegistries({
        ...structuredClone(contentBundle.balance.levels),
        mode: 'crBudget',
        encounterAdjustments: {
            [enc.id]: { level: 3, hpMult: 1.5, damageMult: 1.25 },
        },
    });
    const runB = createRunState({ registries: regCR, classId: 'reaver', seed: 42 });
    const combatB = createRunCombat({
        registries: regCR,
        run: runB,
        rng: createRng(42),
        enemyIds: enc.enemies,
        encounter: enc,
    });

    assert.ok(
        combatB.enemies[0].maxHp > combatA.enemies[0].maxHp,
        `CR Budget hpMult=1.5 should raise combat maxHp (${combatA.enemies[0].maxHp} -> ${combatB.enemies[0].maxHp})`,
    );
});

test('Milestone 3: BuildDifficultyCurve computes floor-by-floor curve across Acts 1-3', () =>
{
    const registries = buildRegistries();
    const enemiesMap = new Map(registries.enemies.all().map(e => [e.id, e]));
    const curve = BuildDifficultyCurve(registries.encounters.all(), enemiesMap, {
        crConfig: registries.balance.levels,
        pool: 'normal',
    });
    assert.equal(curve.length, 9);
    assert.ok(curve[8].targetCr > curve[0].targetCr, 'Target CR rises across Acts 1-3');
});

test(
    'Enhancement: AutoAdjustEncounter tunes squad composition when enabled',
    () =>
{
    const registries = buildRegistries();
    const enemiesMap = new Map(registries.enemies.all().map(e => [e.id, e]));
    const weakMinion = registries.enemies.all().find(e => e.tier !== 'boss');
    const baseCr = ComputeEnemyCR(weakMinion, { level: 1, crConfig: registries.balance.levels }).cr;
    const targetCr = Math.round(baseCr * 2.5);
    const underTunedEnc = {
        id: 'test_under_squad',
        pool: 'normal',
        seat: 'weald',
        enemies: [weakMinion.id],
    };
    const highBudgetConfig = {
        ...structuredClone(registries.balance.levels),
        crBudgets: {
            act1: {
                normal: {
                    min: targetCr - 30,
                    target: targetCr,
                    max: targetCr + 30,
                    minEnemies: 1,
                    maxEnemies: 3,
                },
            },
        },
    };
    const res = AutoAdjustEncounter(underTunedEnc, enemiesMap, {
        act: 1,
        floor: 1,
        crConfig: highBudgetConfig,
        allowCompositionChange: true,
    });
    assert.equal(res.skipped, false);
    assert.equal(res.compositionChanged, true);
    assert.ok(res.adjustment.enemies.length > 1 && res.adjustment.enemies.length <= 3);
});

test(
    'Enhancement: CalibrateDifficultyCurveWithCombat produces empirical combat metrics',
    () =>
{
    const registries = buildRegistries();
    const enemiesMap = new Map(registries.enemies.all().map(e => [e.id, e]));
    const calibrated = CalibrateDifficultyCurveWithCombat(registries.encounters.all(), enemiesMap, {
        registries,
        crConfig: registries.balance.levels,
        pool: 'normal',
        fightsPerPoint: 1,
        maxTurns: 10,
        seed: 7,
    });
    assert.equal(calibrated.length, 9);
    const withSamples = calibrated.filter(pt => pt.empirical && pt.empirical.sampleFights > 0);
    assert.ok(withSamples.length > 0, 'Expected calibrated curve points with real combat samples');
    assert.ok(Number.isFinite(withSamples[0].empirical.winRatePct));
    assert.ok(withSamples[0].empirical.avgTurns >= 1);
});
