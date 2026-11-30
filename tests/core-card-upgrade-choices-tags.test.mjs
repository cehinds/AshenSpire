// Owner ask 2026-10-31: poise and tag upgrade steps take effect on the projected face, the combat identity and
// the save / snapshot validators.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registries, profile } from './helpers/fixcore-combat-rules.mjs';
import { createRunState, validateRunShape } from '../src/model/state.js';
import { projectGameCard } from '../src/model/gameProfile.js';
import { combatProfileFor, combatCardRange } from '../src/model/combatCardProfile.js';
import { upgradeBasic } from '../src/model/cardUpgradeLimits.js';
import { upgradeSignature, applyUpgradeSteps } from '../src/model/cardUpgrade.js';

const ELEMENT_STRIKE = JSON.parse(
    readFileSync(new URL('./fixtures/mechanics/element-step-strike.json', import.meta.url), 'utf8'),
);
const DAMAGE_OP = 'damage';

// The roll's base Strike, with the fixture's damage so an element packet fits the upgrade guard.
function ElementReadyStrike()
{
    const strike = registries.cards.get(ELEMENT_STRIKE.cardId);
    const effects = strike.effects.map(effect =>
    {
        return effect.op === DAMAGE_OP
            ? { ...effect, amount: ELEMENT_STRIKE.damage }
            : effect;
    });
    return { ...strike, effects };
}

const subject = { gameProfile: profile };
const face = (cardId, steps) =>
    projectGameCard(subject, { instanceId: 'i', cardId, upgraded: true, upgradeSteps: steps });
const plain = (cardId) => projectGameCard(subject, { instanceId: 'i', cardId });

test('poise: a hammerBlow face gains poise damage', () =>
{
    const before = plain('core.hammerBlow').effects.find((e) => e.op === 'poiseDamage').amount;
    assert.equal(
        face('core.hammerBlow', [{ k: 'poise', n: 2 }]).effects.find((e) => e.op === 'poiseDamage')
            .amount,
        before + 2,
    );
});

test('range: the combat range follows the step and the old range tag is gone', () =>
{
    const base = combatCardRange(plain('core.strike'));
    assert.equal(base, 'melee');
    const reach = face('core.strike', [{ k: 'tag', tag: 'range:reach' }]);
    assert.equal(combatProfileFor(reach).range, 'reach');
    assert.equal(combatCardRange(reach), 'reach');
    const ranged = face('core.strike', [
        { k: 'tag', tag: 'range:reach' },
        { k: 'tag', tag: 'range:ranged' },
    ]);
    assert.equal(combatCardRange(ranged), 'ranged');
    assert.equal(
        ranged.tags.filter((t) => t.startsWith('range:')).length,
        1,
        'no conflicting range tags',
    );
});

test('targeting: the profile reads area and the damage hits every enemy', () =>
{
    const area = face('core.strike', [{ k: 'tag', tag: 'targeting:area', retarget: 'area' }]);
    assert.equal(combatProfileFor(area).targeting, 'area');
    const hit = area.effects.find((e) => e.op === 'damage');
    assert.equal(hit.target, 'allEnemies');
    assert.equal(
        hit.amount,
        Math.ceil(plain('core.strike').effects.find((e) => e.op === 'damage').amount * 0.75),
    );
    const back = face('core.strike', [
        { k: 'tag', tag: 'targeting:area', retarget: 'area' },
        { k: 'tag', tag: 'targeting:single', retarget: 'single' },
    ]);
    assert.equal(combatProfileFor(back).targeting, 'single');
    assert.equal(back.effects.find((e) => e.op === 'damage').target, 'enemy');
});

test('maneuver and school: the profile reads the new value', () =>
{
    assert.equal(
        combatProfileFor(face('core.hammerBlow', [{ k: 'tag', tag: 'maneuver:attack' }])).maneuver,
        'attack',
    );
    const spell = registries.cards.get('core.cinderDart');
    assert.ok((spell.tags || []).includes('camp:spell'));
    assert.equal(
        combatProfileFor(face('core.cinderDart', [{ k: 'tag', tag: 'school:frost' }])).school,
        'frost',
    );
});

test('element: the face takes the new damage school', () =>
{
    assert.equal(plain('core.strike').damageSchool, 'physical');
    assert.equal(face('core.strike', [{ k: 'tag', damageSchool: 'holy' }]).damageSchool, 'holy');
});

test('rank-down: the face carries rank.cantrip and the instance counts as Basic', () =>
{
    const card = 'core.ironbreaker';
    assert.ok(!face(card, [{ k: 'dmg', n: 1 }]).tags.includes('rank.cantrip'));
    assert.ok(face(card, [{ k: 'tag', tag: 'rank.cantrip' }]).tags.includes('rank.cantrip'));
    const def = registries.cards.get(card);
    assert.equal(upgradeBasic(def), false);
    assert.equal(
        upgradeBasic(def, { upgraded: true, upgradeSteps: [{ k: 'tag', tag: 'rank.cantrip' }] }),
        true,
    );
});

test('the cache key tells each new step apart', () =>
{
    const steps = [
        [{ k: 'poise', n: 1 }],
        [{ k: 'tag', tag: 'range:reach' }],
        [{ k: 'tag', tag: 'targeting:area', retarget: 'area' }],
        [{ k: 'tag', damageSchool: 'fire' }],
        [{ k: 'tag', tag: 'rank.cantrip' }],
    ];
    assert.equal(
        new Set(steps.map((s) => upgradeSignature({ upgradeSteps: s }))).size,
        steps.length,
    );
});

test('a save with the new steps validates, and a bad tag step is refused', () =>
{
    const run = createRunState({
        registries,
        classId: 'reaver',
        seed: 504,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    const card = run.deck.find((c) => c.cardId === 'core.strike');
    card.upgraded = true;
    card.upgradeSteps = [
        { k: 'poise', n: 1 },
        { k: 'tag', tag: 'range:reach' },
        { k: 'tag', tag: 'targeting:area', retarget: 'area' },
        { k: 'tag', damageSchool: 'arcane' },
        { k: 'tag', tag: 'rank.cantrip' },
    ];
    const problems = (r) => [validateRunShape(r)].flat().filter(Boolean);
    const json = JSON.parse(JSON.stringify(run));
    assert.deepEqual(
        json.deck.find((c) => c.instanceId === card.instanceId).upgradeSteps,
        card.upgradeSteps,
        'round-trips through JSON',
    );
    const text = JSON.stringify(problems(run));
    assert.ok(!text.includes('upgradeSteps'), text);
    card.upgradeSteps = [{ k: 'tag', tag: 'range:far' }];
    assert.ok(
        JSON.stringify(problems(run)).includes('upgradeSteps'),
        'a tag outside the vocabulary is a problem',
    );
});

test('a school change on a non-damaging spell projects a valid face and profile', () =>
{
    for (const id of ['core.mendingTouch', 'core.hexmark'])
    {
        const before = plain(id);
        const after = face(id, [{ k: 'tag', tag: 'school:divine' }]);
        assert.equal(combatProfileFor(after).school, 'divine');
        assert.equal(combatProfileFor(after).camp, 'spell');
        assert.deepEqual(after.effects, before.effects, 'school changes typing only');
    }
});

test('an element step carries the exposure an authored card of that school builds, so combat reads both', async () =>
{
    const { nextUpgradeOptions } = await import('../src/model/cardUpgradeLimits.js');
    const floor = registries.balance.exposure.elementUpgradeBuildup;
    const authored = [...registries.cards.ids()].map((id) => registries.cards.get(id)).find((c) =>
        c.id.startsWith('core.') && c.damageSchool === 'magic' && c.manaCost > 0
        && c.exposureBuildupPerHit > 0
    );
    assert.ok(authored, 'an authored Mana spell of the magic school');
    assert.equal(
        floor,
        5,
        'an element step carries the shipped balance.exposure.elementUpgradeBuildup (not a floor on any card, owner 2026-11-22)',
    );
    const run = { seed: 504, level: { level: 5 }, gameProfile: profile };
    const element = [];
    for (let n = 0; n < 200; n += 1)
    {
        const instance = { instanceId: `e${n}`, cardId: 'core.strike', rank: 2 };
        for (
            const step of nextUpgradeOptions(
                { ...run, seed: n },
                instance,
                ElementReadyStrike(),
                registries,
                20,
                { everyFamily: true },
            )
        )
        {
            if (step.damageSchool)
            {
                element.push(step);
            }
        }
    }
    assert.ok(
        element.length > 0 && element.every((s) => s.exposureBuildupPerHit === floor),
        'every element step names the floor',
    );
    const stepped = face('core.strike', [element[0]]);
    assert.equal(stepped.damageSchool, element[0].damageSchool);
    assert.equal(stepped.exposureBuildupPerHit, floor);
    assert.equal(plain('core.strike').exposureBuildupPerHit, 0, 'the base is untouched');
});

test('an explicit range / targeting field follows the identity step (rimeNeedle)', () =>
{
    const id = [...registries.cards.ids()].find((c) => /rimeNeedle/i.test(c));
    const base = registries.cards.get(id);
    assert.ok(
        base.range !== undefined && base.targeting !== undefined,
        'rimeNeedle carries explicit fields',
    );
    const stepped = (steps) =>
        projectGameCard(subject, {
            instanceId: 'i',
            cardId: id,
            upgraded: true,
            upgradeSteps: steps,
        }) || applyUpgradeSteps(base, steps);
    const ranged = stepped([{ k: 'tag', tag: 'range:ranged' }]);
    assert.equal(combatProfileFor(ranged).range, 'ranged');
    const area = stepped([{ k: 'tag', tag: 'targeting:area', retarget: 'area' }]);
    assert.equal(combatProfileFor(area).targeting, 'area');
    assert.equal(area.effects.find((e) => e.op === 'damage').target, 'allEnemies');
    const back = applyUpgradeSteps(area, [{
        k: 'tag',
        tag: 'targeting:single',
        retarget: 'single',
    }]);
    assert.equal(combatProfileFor(back).targeting, 'single');
});

test('an element-stepped Strike with a slashing weapon adds a fire packet to its slashing hit in combat; an un-stepped one stays physical', async () =>
{
    const { live } = await import('./helpers/fixcore-combat-rules.mjs');
    const { tacticalCarrier } = await import('../src/engine/combatCardTactics.js');
    const { magicShareOf, isMagicalHit } = await import('../src/model/combatRatings.js');
    const { nextUpgradeOptions } = await import('../src/model/cardUpgradeLimits.js');
    const { createRng } = await import('../src/engine/rng.js');
    const { createRunCombat } = await import('../src/engine/runCombat.js');
    const { dispatch } = await import('../src/engine/combat.js');
    // The step the generator really writes for fire.
    let step = null;
    for (let n = 0; n < 400 && !step; n += 1)
    {
        step = nextUpgradeOptions(
            { seed: n, level: { level: 5 }, gameProfile: profile },
            { instanceId: `f${n}`, cardId: 'core.strike', rank: 2 },
            ElementReadyStrike(),
            registries,
            20,
            { everyFamily: true },
        ).find((s) => s.damageSchool === 'fire');
    }
    assert.ok(step, 'a fire element step is rolled');
    // Owner, 2026-11-19: the element ADDS a packet; the step stores its size, and the card's magic share is packet / total (a step saved before packets, `magicShare: 1`, still plays whole).
    assert.deepEqual([step.tag, step.damage, step.magicShare], ['school:fire', 'fire', undefined]);
    assert.ok(Number.isInteger(step.packet) && step.packet >= 2, 'the packet size is stored');
    const combat = live();
    const carrierFor = (steps) =>
    {
        const f = projectGameCard(subject, {
            instanceId: 'i',
            cardId: 'core.strike',
            ...(steps ? { upgraded: true, upgradeSteps: steps } : {}),
        });
        const ref = {
            cardId: 'core.strike',
            damageSchool: f.damageSchool,
            exposureBuildupPerHit: f.exposureBuildupPerHit,
            ...(Number.isFinite(f.magicShare) ? { magicShare: f.magicShare } : {}),
            sourceHand: 'right',
        };
        return tacticalCarrier(f, ref, combat, combat.player);
    };
    const share = (c) =>
        magicShareOf({
            ...c.combatProfile,
            ...(Number.isFinite(c.magicShare) ? { magicShare: c.magicShare } : {}),
        });
    const plainCarrier = carrierFor(null), fireCarrier = carrierFor([step]);
    assert.equal(plainCarrier.combatProfile.damageType, 'slashing');
    assert.equal(share(plainCarrier), 0);
    assert.equal(isMagicalHit(combat, plainCarrier), false);
    assert.equal(fireCarrier.combatProfile.damageType, 'fire');
    assert.equal(fireCarrier.combatProfile.school, 'fire');
    assert.equal(fireCarrier.combatProfile.maneuver, 'attack', 'the card stays an Attack');
    assert.equal(
        fireCarrier.combatProfile.camp,
        'physical',
        'and a physical-camp card: it is not a spell',
    );
    const printed = plainCarrier
        ? projectGameCard(subject, { instanceId: 'i', cardId: 'core.strike' }).effects.find((e) =>
            e.op === 'damage'
        ).amount
        : 0;
    assert.ok(
        Math.abs(share(fireCarrier) - step.packet / (printed + step.packet)) < 1e-9,
        'the magic share is the packet over the whole hit',
    );
    assert.ok(share(fireCarrier) > 0 && share(fireCarrier) < 1);
    assert.equal(
        fireCarrier.physicalDamageType,
        'slashing',
        "the physical part is still the weapon's blow",
    );
    assert.equal(isMagicalHit(combat, fireCarrier), true);
    // Played: the same Strike, stepped, no longer hits for the weapon's physical damage.
    const hpLost = (steps) =>
    {
        const run = createRunState({
            registries,
            classId: 'reaver',
            seed: 511,
            profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
        });
        for (const s of run.deck.filter((c) => c.cardId === 'core.strike'))
        {
            if (steps)
            {
                s.upgraded = true;
                s.upgradeSteps = steps;
            }
        }
        const fight = createRunCombat({
            registries,
            run,
            rng: createRng(511),
            enemyIds: ['wanderingSoldier'],
        });
        for (const e of [fight.player, ...fight.enemies])
        {
            Object.assign(e, { hp: 100, maxHp: 100, block: 0, barrier: 0 });
        }
        const card = fight.piles.hand.find((c) => c.cardId === 'core.strike');
        dispatch(fight, {
            type: 'playCard',
            cardInstanceId: card.instanceId,
            targetId: fight.enemies[0].id,
        });
        return 100 - fight.enemies[0].hp;
    };
    assert.notEqual(
        hpLost([step]),
        hpLost(null),
        'the fire Strike routes part of its hit through the magic lane',
    );
});

test('a fire step rewrites the damage components of an authored mixed hit (ruinousBlow)', async () =>
{
    const { live } = await import('./helpers/fixcore-combat-rules.mjs');
    const { tacticalCarrier } = await import('../src/engine/combatCardTactics.js');
    const { magicShareOf } = await import('../src/model/combatRatings.js');
    const base = registries.cards.get('ruinousBlow');
    const id = base.id;
    assert.ok(
        base.attack.components.some((c) => c.type === 'arcane'),
        'it is authored as blunt + arcane',
    );
    const step = {
        k: 'tag',
        tag: 'school:fire',
        damage: 'fire',
        damageSchool: 'fire',
        magicShare: 1,
        exposureBuildupPerHit: 5,
    };
    const combat = live();
    const carrierFor = (steps) =>
    {
        const f = projectGameCard(subject, {
            instanceId: 'i',
            cardId: id,
            ...(steps ? { upgraded: true, upgradeSteps: steps } : {}),
        }) || (steps ? applyUpgradeSteps(base, steps) : base);
        const ref = {
            cardId: id,
            damageSchool: f.damageSchool,
            exposureBuildupPerHit: f.exposureBuildupPerHit,
            ...(Number.isFinite(f.magicShare) ? { magicShare: f.magicShare } : {}),
            sourceHand: 'right',
        };
        return tacticalCarrier(f, ref, combat, combat.player);
    };
    const plain = carrierFor(null), fire = carrierFor([step]);
    assert.ok(plain.combatProfile.damageComponents.some((c) => c.type === 'arcane'));
    assert.equal(fire.combatProfile.damageType, 'fire');
    assert.ok(
        fire.attack.components.every((c) => c.type === 'fire'),
        'no blunt or arcane part is left',
    );
    assert.ok(!(fire.combatProfile.damageComponents || []).some((c) => c.type !== 'fire'));
    assert.deepEqual(
        fire.attack.components.map((c) => c.weight),
        base.attack.components.map((c) => c.weight),
        'the shares stay',
    );
    assert.equal(magicShareOf({ ...fire.combatProfile, magicShare: fire.magicShare }), 1);
    assert.deepEqual(
        base.attack.components.map((c) => c.type),
        ['blunt', 'arcane'],
        'the base card is untouched',
    );
});
