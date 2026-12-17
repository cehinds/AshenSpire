import test from 'node:test';
import assert from 'node:assert/strict';
import { AttributeIdsOf, DefaultAttributeIds } from '../src/model/attributeIds.js';
import { CombatRatingsEnabled, PoiseEnabled } from '../src/model/simpleCombatFlags.js';
import {
    CombatScalingValue,
    derivedStatRuleProblems,
    resolveDerivedStatRules,
    statRowValue,
} from '../src/model/derivedStats.js';
import { attributeRatingReceipt } from '../src/model/ratingFormula.js';
import { ratingValue, sourceRatingValue, persistentWardMaximum } from '../src/model/combatRatings.js';
import { gameProfileStatOptions } from '../src/model/gameProfileRun.js';
import { ChangeAttribute, LiveAttribute } from '../src/engine/liveStats.js';
import { computeBlockGain } from '../src/engine/actions.js';
import { profileHandSize } from '../src/engine/gameProfileCombat.js';
import { ProfileDamageOffense } from '../src/model/profileDamageOffense.js';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';
import { NeedsRebuild } from '../tools/content-editor-build.mjs';

const FOUR_STAT_IDS = ['might', 'agility', 'con', 'mind'];
const FOUR_STAT_REGISTRIES = {
    attributes: {
        ids: () => FOUR_STAT_IDS,
    },
    derivedStatRules: {
        rulesetVersion: 8,
        defaults: { perLevel: 0 },
        rules: {
            energy: { base: 3, agility: 1 },
            openingHand: { base: 4, min: 1, max: 10 },
            draw: { base: 4, min: 1, max: 10 },
            handSize: { base: 8, min: 1, max: 20 },
            hp: { base: 40, con: 10 },
            stamina: { base: 3, agility: 1 },
            mana: { base: 1, mind: 1 },
            ward: { base: 0 },
            poise: { base: 0 },
        },
        combatScaling: {
            damage: { base: 0, might: 1 },
            block: { base: 0 },
        },
    },
};

test('AttributeIdsOf reads custom attribute registries, options, and falls back to shipped defaults', () =>
{
    assert.deepEqual(AttributeIdsOf({ registries: FOUR_STAT_REGISTRIES }), FOUR_STAT_IDS);
    assert.deepEqual(AttributeIdsOf({ attributeIds: FOUR_STAT_IDS }), FOUR_STAT_IDS);
    assert.deepEqual(AttributeIdsOf(FOUR_STAT_IDS), FOUR_STAT_IDS);
    assert.ok(DefaultAttributeIds().length >= 4);
});

test('derivedStatRules validates and evaluates custom 4-stat system with combatScaling', () =>
{
    const problems = derivedStatRuleProblems(FOUR_STAT_REGISTRIES.derivedStatRules, {
        attributeIds: FOUR_STAT_IDS,
    });
    assert.deepEqual(problems, []);

    const attrs = { might: 3, agility: 2, con: 1, mind: 2 };
    assert.equal(
        statRowValue(FOUR_STAT_REGISTRIES.derivedStatRules.rules.hp, { attributes: attrs, level: 1 }).value,
        50,
    );
    assert.equal(
        statRowValue(FOUR_STAT_REGISTRIES.derivedStatRules.rules.stamina, { attributes: attrs, level: 1 }).value,
        5,
    );
    assert.equal(
        statRowValue(FOUR_STAT_REGISTRIES.derivedStatRules.rules.mana, { attributes: attrs, level: 1 }).value,
        3,
    );
    assert.equal(CombatScalingValue(FOUR_STAT_REGISTRIES, 'damage', attrs, 1), 3);
    assert.equal(CombatScalingValue(FOUR_STAT_REGISTRIES, 'block', attrs, 1), 0);
});

test('CombatRatingsEnabled and PoiseEnabled cleanly disable AR/DR/PR/Ward/Poise independently', () =>
{
    const disabledCtx = {
        gameProfile: {
            modules: {
                stagger: { poise: false },
                stats: { combatRatings: false },
            },
        },
        registries: FOUR_STAT_REGISTRIES,
    };

    assert.equal(PoiseEnabled(disabledCtx), false);
    assert.equal(CombatRatingsEnabled(disabledCtx), false);
    assert.equal(ratingValue(disabledCtx, { ratings: { ar: 12, dr: 8 } }, 'ar'), 0);
    assert.equal(sourceRatingValue(disabledCtx, { ratings: { pr: 9 } }, 'pr'), 0);
    assert.equal(persistentWardMaximum(disabledCtx, { ratings: { ward: 10 } }), 0);

    // Poise stays independent when combatRatings is off but poise is on.
    const poiseOnlyCtx = {
        gameProfile: { modules: { stagger: { poise: true }, stats: { combatRatings: false } } },
    };
    assert.equal(ratingValue(poiseOnlyCtx, { ratings: { poise: 6, ar: 10 } }, 'poise'), 6);
    assert.equal(ratingValue(poiseOnlyCtx, { ratings: { poise: 6, ar: 10 } }, 'ar'), 0);

    // attributeRatingReceipt returns 0 when enabled: false even when a formula row is present.
    const emptyReceipt = attributeRatingReceipt(
        { enabled: false, ratings: { ar: { base: 5, might: 2 } }, registries: FOUR_STAT_REGISTRIES },
        { might: 2, agility: 1, con: 1, mind: 0 },
        'ar',
    );
    assert.equal(emptyReceipt.value, 0);
});

test('ProfileDamageOffense uses combatScaling.damage for physical and magic hits when combatRatings disabled', () =>
{
    const ctx = {
        gameProfile: {
            foundation: { mode: 'configured' },
            modules: {
                stagger: { poise: false },
                stats: { combatRatings: false },
                effects: { mode: 'configured', baseDamageMultiplier: 1 },
                stances: { mode: 'configured' },
                defenses: { mode: 'configured', include: ['block'] },
            },
        },
        registries: FOUR_STAT_REGISTRIES,
    };
    const attacker = {
        id: 'player',
        kind: 'player',
        attributes: { might: 4, agility: 1, con: 1, mind: 2 },
        ratings: { ar: 99, pr: 99 },
        level: 1,
    };
    const defender = { id: 'enemy', kind: 'enemy', statuses: {} };
    const readers = {
        getAdd: () => 0,
        AttackDamageMultiplier: () => 1,
        FluxMultiplier: () => 1,
        StanceWeaknessMultiplier: () => 1,
        ElementReceiptStages: () => null,
        defensiveCombatStance: () => ({}),
        hitWeaknessTriggers: () => [],
        matchingHitWeaknesses: () => [],
        weaknessLabel: () => '',
    };

    const physical = ProfileDamageOffense(
        ctx,
        attacker,
        defender,
        6,
        { combatProfile: { camp: 'physical' } },
        readers,
    );
    const spell = ProfileDamageOffense(
        ctx,
        attacker,
        defender,
        6,
        { combatProfile: { camp: 'spell' }, magicShare: 1 },
        readers,
    );

    assert.equal(physical.raw, 10, 'physical attack: 6 base + 4 might, AR ignored');
    assert.equal(spell.raw, 10, 'magic attack: 6 base + 4 might, PR ignored');
});

test('computeBlockGain skips DR when combatRatings disabled and reads combatScaling.block', () =>
{
    const ctx = {
        gameProfile: {
            foundation: { mode: 'configured' },
            modules: {
                stats: { combatRatings: false },
                defenses: { mode: 'configured', include: ['block'] },
                effects: { mode: 'configured' },
            },
        },
        registries: {
            derivedStatRules: {
                combatScaling: {
                    block: { base: 2, con: 0 },
                },
            },
        },
    };
    const entity = {
        id: 'player',
        attributes: { might: 0, agility: 0, con: 1, mind: 0 },
        ratings: { dr: 50 },
        statuses: {},
        level: 1,
    };
    assert.equal(computeBlockGain(ctx, entity, 5, null), 7, '5 base + 2 combatScaling.block, DR ignored');
});

test('ChangeAttribute accepts custom registry attributes like might', () =>
{
    const ctx = {
        registries: FOUR_STAT_REGISTRIES,
        player: {
            id: 'player',
            attributes: { might: 1, agility: 0, con: 0, mind: 0 },
            maxHp: 40,
            hp: 40,
            maxStamina: 3,
            stamina: 3,
            maxMana: 1,
            mana: 1,
        },
    };
    assert.equal(ChangeAttribute(ctx, ctx.player, 'might', 2, { thisTurn: true }), true);
    assert.equal(LiveAttribute(ctx.player, 'might'), 3);
});

test('profileHandSize supports handAttribute: null for equipment-only hand size', () =>
{
    const ctx = {
        gameProfile: {
            modules: {
                cards: {
                    mode: 'configured',
                    handBase: 4,
                    handAttribute: null,
                    handPointsPerIncrease: 1,
                },
            },
        },
        attributes: { intelligence: 10, mind: 10 },
    };
    assert.equal(profileHandSize(ctx), 4);
});

test('resolveDerivedStatRules preserves combatScaling and gameProfileStatOptions respects handAttribute: null', () =>
{
    const resolved = resolveDerivedStatRules(FOUR_STAT_REGISTRIES.derivedStatRules, {
        attributeIds: FOUR_STAT_IDS,
    });
    assert.equal(CombatScalingValue(resolved, 'damage', { might: 5 }, 1), 5);

    const profile = {
        gameProfile: {
            foundation: { mode: 'configured' },
            modules: { stats: { mode: 'configured' } },
            content: {
                stats: {
                    handBase: 4,
                    handAttribute: null,
                    handPointsPerIncrease: 1,
                    secondaryPolicy: 'primaryOnly',
                    levelGains: { con: { hp: 10 }, agility: { sp: 1 }, mind: { mp: 1 } },
                    poolBases: { hp: 40, stamina: 3, mana: 1 },
                },
            },
        },
    };
    const opts = gameProfileStatOptions(profile, 'reaver', { attributeIds: FOUR_STAT_IDS });
    assert.equal(opts.explicitOverride.rules.draw.base, 4);
    assert.equal(opts.explicitOverride.rules.draw.intelligence, undefined);
});

test('Score Studio contentEditor exposes dynamic stat and system module sections with rebuild triggers', () =>
{
    const ids = new Set((EDITOR_CONFIG.sections || []).map((section) => section.id));
    for (const required of ['attributes', 'derivedStats', 'coreStats', 'systemModules'])
    {
        assert.ok(ids.has(required), `Missing contentEditor section: ${required}`);
    }
    assert.equal(NeedsRebuild('games/ashenspire/content/attributes.json'), true);
    assert.equal(NeedsRebuild('games/ashenspire/content/derivedStatRules.json'), true);
    assert.equal(NeedsRebuild('games/ashenspire/packs/core/stats.json'), true);
    assert.equal(NeedsRebuild('games/ashenspire/game.json'), true);
});
