// tests/rewards-designer.test.mjs — Milestone 2 verification:
// Composable reward rules (WHEN -> IF -> FREQUENCY / ODDS / PITY / CAPS -> GIVE),
// Named Loot Tables with affinity weighting, Per-Enemy Drop Overrides, Effective Odds,
// 100-Fight Simulator, and Sandbox/runtime rollDynamicCombatRewards parity.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ApplyDynamicSpoilsToRun,
    EffectiveDropOdds,
    EvaluateRewardRules,
    REWARD_GIVE_KINDS,
    REWARD_TRIGGERS,
    RollLootTable,
    SimulateRewardFights,
} from '../src/model/rewardRules.js';
import { createRunState } from '../src/model/state.js';
import { rollDynamicCombatRewards } from '../src/engine/encounters.js';
import { createRng } from '../src/engine/rng.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';

test('Milestone 2: composable reward rules support triggers, conditions, pity ramp, caps, and named loot tables', () =>
{
    assert.ok(REWARD_TRIGGERS.length >= 8);
    assert.ok(REWARD_GIVE_KINDS.length >= 9);

    const rewardsConfig = {
        ...structuredClone(contentBundle.balance.rewards),
        lootTables: [
            {
                id: 'elite_trove',
                name: 'Elite Trove',
                entries: [
                    { id: 'amberShard', kind: 'relic', name: 'Amber Shard', rarity: 'rare', weight: 10 },
                    { id: 'straightSword', kind: 'weapon', name: 'Straight Sword', rarity: 'common', weight: 20, classId: 'reaver', classAffinityMult: 2 },
                ],
            },
        ],
        customRules: [
            {
                id: 'pity_trove',
                name: 'Pity Elite Drop',
                enabled: true,
                when: 'combatWon',
                if: { pool: 'elite', act: 1 },
                frequency: {
                    guaranteed: false,
                    chancePct: 0,
                    pity: { enabled: true, basePct: 0, stepPct: 50, resetOnDrop: true },
                    everyN: 1,
                },
                caps: { maxPerRun: 2 },
                give: [{ kind: 'lootTable', lootTableId: 'elite_trove', choices: 1 }],
            },
        ],
        enemyDrops: {
            wanderingSoldier: {
                enabled: true,
                cinders: [30, 30],
                xpBonus: 20,
                bonusDropChancePct: 100,
                guaranteedDrops: [{ kind: 'flasks', amount: 1 }],
                bonusDrops: [{ kind: 'relics', itemId: 'amberShard', choices: 1 }],
            },
        },
    };

    const state = {};
    const rng = createRng(99);
    // Fight 1: 0% chance -> miss, pityMisses = 1 (next chance 50%)
    const first = EvaluateRewardRules({
        rewardsConfig,
        event: 'combatWon',
        context: { act: 1, floor: 1, pool: 'elite', classId: 'reaver', resetFightCounters: true },
        rng,
        state,
    });
    assert.equal(first.firedRules.length, 0);
    assert.equal(state.rules.pity_trove.pityMisses, 1);

    // Run 6 fights; pity guarantees firing at least twice and cap maxPerRun=2 stops at 2!
    let fires = 0;
    for (let idx = 0; idx < 10; idx += 1)
    {
        const res = EvaluateRewardRules({
            rewardsConfig,
            event: 'combatWon',
            context: { act: 1, floor: idx + 2, pool: 'elite', classId: 'reaver', resetFightCounters: true },
            rng,
            state,
        });
        fires += res.firedRules.length;
    }
    assert.equal(fires, 2, 'Pity should guarantee drops and maxPerRun=2 should cap total fires');
});

test('Milestone 2: per-enemy drop overrides drop in Sandbox/runtime rollDynamicCombatRewards', () =>
{
    const registries = createRegistries({
        ...contentBundle,
        balance: {
            ...contentBundle.balance,
            rewards: {
                ...structuredClone(contentBundle.balance.rewards),
                enemyDrops: {
                    wanderingSoldier: {
                        enabled: true,
                        cinders: [50, 50],
                        xpBonus: 25,
                        bonusDropChancePct: 100,
                        guaranteedDrops: [{ kind: 'flasks', amount: 2 }],
                        bonusDrops: [{ kind: 'relics', itemId: 'amberShard', choices: 1 }],
                    },
                },
            },
        },
    });
    const run = { actNumber: 1, floor: 2, class: 'reaver' };
    const spoils = rollDynamicCombatRewards(registries, createRng(42), run, {
        event: 'combatWon',
        pool: 'normal',
        enemyIds: ['wanderingSoldier'],
    });
    assert.equal(spoils.cinders, 50);
    assert.equal(spoils.xp, 25);
    assert.equal(spoils.flasks, 2);
    assert.equal(spoils.relics.length, 1);
    assert.equal(spoils.relics[0].id, 'amberShard');
});

test('Milestone 2: EffectiveDropOdds and SimulateRewardFights (100 fights) produce deterministic expected spoils', () =>
{
    const config = {
        ...structuredClone(contentBundle.balance.rewards),
        customRules: [
            {
                id: 'guaranteed_cinders',
                name: 'Bonus Spoils',
                enabled: true,
                when: 'combatWon',
                if: { pool: 'normal' },
                frequency: { guaranteed: true, chancePct: 100 },
                give: [{ kind: 'cinders', min: 10, max: 10 }],
            },
        ],
    };
    const odds = EffectiveDropOdds(config, { act: 1, classId: 'reaver' });
    assert.equal(odds.normal.matchingRules.length, 1);
    assert.equal(odds.normal.matchingRules[0].chancePct, 100);

    const simA = SimulateRewardFights({ rewardsConfig: config, fights: 100, act: 1, pool: 'normal', seed: 42 });
    const simB = SimulateRewardFights({ rewardsConfig: config, fights: 100, act: 1, pool: 'normal', seed: 42 });
    assert.deepEqual(simA, simB, '100-fight simulation must be deterministic for a fixed seed');
    assert.equal(simA.totals.ruleFires.guaranteed_cinders, 100);
    assert.ok(simA.averagesPerFight.cinders >= 55, 'Expected base + 10 bonus cinders per fight');
    assert.ok(simA.expectedPerAct.flasks > 0, 'Expected flask drops over an act');
});

test('Milestone 2: RollLootTable returns distinct weighted picks', () =>
{
    const table = {
        id: 't1',
        entries: [
            { id: 'a', kind: 'card', weight: 10 },
            { id: 'b', kind: 'card', weight: 20 },
            { id: 'c', kind: 'relic', weight: 30 },
        ],
    };
    const picks = RollLootTable(table, { rng: createRng(7), context: { classId: 'reaver' }, rewardsConfig: {}, choices: 2 });
    assert.equal(picks.length, 2);
    assert.notEqual(picks[0].id, picks[1].id);
});

test(
    'Enhancement: ApplyDynamicSpoilsToRun routes relics, cards, gear, flasks, xp, and feats',
    () =>
    {
        const registries = createRegistries(contentBundle);
        const run = createRunState({
            registries,
            classId: 'reaver',
            seed: 42,
        });
        const sampleCardId = registries.cards.ids().find(id => id.startsWith('core.'));
        const sampleRelicId = registries.relics.ids().find(id => !run.relics.includes(id));
        const armaments = registries.equipment.armaments || [];
        const sampleWeapon = armaments.find(weapon => !run.loadout.storage.includes(weapon.id));
        const armourList = registries.equipment.armour || [];
        const sampleArmor = armourList.find(armour => armour.classId === 'reaver');
        if (run.flaskCharges)
        {
            run.flaskCharges.hpCurrent = Math.max(0, run.flaskCharges.hp - 1);
        }
        let xpGranted = 0;
        const spoils = {
            relics: sampleRelicId
                ? [{ id: sampleRelicId, source: 'test' }]
                : [],
            cards: sampleCardId
                ? [{ id: sampleCardId, source: 'test' }]
                : [],
            weapons: sampleWeapon
                ? [{ id: sampleWeapon.id, source: 'test' }]
                : [],
            armors: sampleArmor
                ? [{ id: sampleArmor.id, source: 'test' }]
                : [],
            flasks: 1,
            xp: 30,
            feats: 1,
        };
        const { applied } = ApplyDynamicSpoilsToRun(registries, run, spoils, {
            awardXp: amount =>
            {
                xpGranted += amount;
                return { gained: amount, levelUps: 0 };
            },
        });
        assert.ok(
            applied.length >= 5,
            `Expected at least 5 dynamic spoils applied, got ${applied.length}`,
        );
        if (sampleRelicId)
        {
            assert.ok(run.relics.includes(sampleRelicId));
        }
        if (sampleCardId)
        {
            assert.ok(run.sideboard.some(card => card.cardId === sampleCardId));
        }
        if (sampleWeapon)
        {
            assert.ok(run.loadout.storage.includes(sampleWeapon.id));
        }
        if (sampleArmor)
        {
            const boughtArmour = run.loadout.boughtArmour || [];
            assert.ok(boughtArmour.some(armour => armour.id === sampleArmor.id));
        }
        assert.equal(xpGranted, 30);
        assert.equal(run.bonusFeats, 1);
    },
);
