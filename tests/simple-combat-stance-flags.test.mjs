// stances.builtInBenefits and stances.sameStanceDiscount
// (docs/design/SIMPLE-COMBAT-PLAN.md step 1): off removes each stance's own bonus,
// or the same-stance cuts; on (Core today) keeps them.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    AttackDamageMultiplier,
    BlockGainMultiplier,
    NeutralExtraDraw,
    StanceWeaknessMultiplier,
} from '../src/engine/stanceBenefits.js';
import { stanceEffectiveness, stanceStaminaCost } from '../src/model/stanceRules.js';
import {
    SimpleCombatFixture,
    SimpleCombatRegistries,
    SimpleCombatFight,
} from './helpers/simple-combat.mjs';
import { WithFixCoreFactors } from './helpers/mech-c.mjs';

const BENEFITS_OFF = 'stanceBenefitsOff';
const DISCOUNT_OFF = 'sameStanceDiscountOff';
const ATTACK_STANCE = 'attack';
const DEFEND_STANCE = 'defend';
const NEUTRAL_STANCE = 'neutral';
const PROBE = SimpleCombatFixture.stanceProbe;
// Owner ruling 2026-11-28 ships these stance factors as 1; the fight's rules carry the fixture's.
const BENEFIT_FACTORS = [
    'attackStance',
    'defendBlock',
    'idleWeakness',
];
const DISCOUNT_FACTORS = ['sameStance'];

function withFactors(combat, groupNames)
{
    combat.fixCoreRules = WithFixCoreFactors({ ...combat.fixCoreRules }, ...groupNames);
    return combat;
}

function withStanceFactors(combat)
{
    return withFactors(combat, BENEFIT_FACTORS);
}

function inStance(entity, maneuver)
{
    return {
        ...entity,
        combatStance: {
            ...PROBE.stance,
            maneuver,
        },
    };
}

function benefitReadings(combat)
{
    const player = combat.player;
    return {
        attack: AttackDamageMultiplier(combat, inStance(player, ATTACK_STANCE), null),
        defendBlock: BlockGainMultiplier(combat, inStance(player, DEFEND_STANCE)),
        idleDraw: NeutralExtraDraw(combat, { ...player, combatStance: null }, PROBE.secondTurn),
        idleWeakness: StanceWeaknessMultiplier(combat, null, NEUTRAL_STANCE, {}),
    };
}

function discountReadings(combat)
{
    const enemy = {
        ...combat.enemies[0],
        combatStance: PROBE.stance,
    };
    return {
        sp: stanceStaminaCost(PROBE.baseSp, enemy, PROBE.carrier, combat),
        effectiveness: stanceEffectiveness(combat, enemy, PROBE.carrier),
    };
}

test('stances.builtInBenefits on: Attack, Defend and Idle keep their bonuses', () =>
{
    const readings = benefitReadings(
        withStanceFactors(SimpleCombatFight(SimpleCombatRegistries())),
    );
    assert.ok(readings.attack > 1, 'Attack adds damage');
    assert.ok(readings.defendBlock > 1, 'Defend adds Block');
    assert.ok(readings.idleDraw > 0, 'Idle draws an extra card');
    assert.ok(readings.idleWeakness > 1, 'Idle is weak');
});

test('stances.builtInBenefits off: no stance bonus, the Idle weakness stays', () =>
{
    const fight = withStanceFactors(SimpleCombatFight(SimpleCombatRegistries(BENEFITS_OFF)));
    const readings = benefitReadings(fight);
    assert.equal(readings.attack, 1);
    assert.equal(readings.defendBlock, 1);
    assert.equal(readings.idleDraw, 0);
    assert.ok(readings.idleWeakness > 1, 'weaknesses are not benefits');
});

test('stances.sameStanceDiscount on: the held stance cuts SP and raises the effect', () =>
{
    const fight = withFactors(SimpleCombatFight(SimpleCombatRegistries()), DISCOUNT_FACTORS);
    const readings = discountReadings(fight);
    assert.ok(readings.sp < PROBE.baseSp, 'same stance costs less');
    assert.ok(readings.effectiveness > 1, 'same stance hits harder');
});

test('stances.sameStanceDiscount off: full price and no effectiveness bonus', () =>
{
    const registries = SimpleCombatRegistries(DISCOUNT_OFF);
    const fight = withFactors(SimpleCombatFight(registries), DISCOUNT_FACTORS);
    const readings = discountReadings(fight);
    assert.equal(readings.sp, PROBE.baseSp);
    assert.equal(readings.effectiveness, 1);
});
