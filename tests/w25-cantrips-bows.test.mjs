// W25-C2 (owner, 2026-11-14): "remove all ranged tag from cards", cantrips that matter, school-matched status cards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { rollUpgradeOptions, upgradeStepRng } from '../src/model/cardUpgradeSteps.js';
import { objectTagIds } from '../src/content/tags.js';
import { combatProfileFor } from '../src/model/combatCardProfile.js';
import {
    applyCombatExpansionMartial,
    combatExpansionMartialOverlay,
} from '../src/content/combatExpansionMartial.js';

const profile = resolveGameProfile('core');
const reg = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);
const cards = profile.content.cards;
const tagsOf = card => card.cardTags ?? card.tags ?? [];
const schoolOf = card => tagsOf(card).find(tag => tag.startsWith('school:'))?.slice(7) || '';
const statusesOf = effects =>
    (effects || []).filter(e => e.op === 'applyStatus').map(e => e.status);
// The status a school's cards carry (owner: fire -> Burn, frost -> Chill, necrotic/decay -> Weak or its build-up, divine -> regeneration or non-damaging suppression).
// Lightning cantrips Shock through the Lightning contest rule on the hit (tests/element-lightning.test.mjs), so they print no status.
const SCHOOL_STATUS = {
    fire: ['burn'],
    frost: ['chill'],
    divine: ['regen', 'weak', 'frail'],
    decay: ['venom', 'necroticBlight', 'weak', 'frail'],
    lightning: ['shock'],
};

test('no shipped card, authored or projected, carries maneuver:ranged; the nine bow cards are Reach attacks', () =>
{
    for (const card of contentBundle.cards)
    {
        assert.ok(!objectTagIds('card', card.id).includes('maneuver:ranged'), card.id);
    }
    for (const card of reg.cards.all())
    {
        assert.ok(!tagsOf(card).includes('maneuver:ranged'), card.id);
    }
    for (
        const id of [
            'aspDart',
            'ricochet',
            'fanOfKnives',
            'toxicVolley',
            'pinningShot',
            'arrowVolley',
            'aimedShot',
            'barbedArrow',
            'lethalDose',
        ]
    )
    {
        const row = combatExpansionMartialOverlay[id];
        assert.equal(row.maneuver, 'attack', id);
        assert.equal(row.range, 'reach', id);
        assert.equal(row.projectile, true, id);
    }
    assert.equal(combatExpansionMartialOverlay.nockAndWait.maneuver, 'counter');
});

test('a bow card plays as an attack at Reach', () =>
{
    for (const id of ['aimedShot', 'barbedArrow', 'arrowVolley'])
    {
        const card = reg.cards.get(id);
        const profileOf = combatProfileFor(applyCombatExpansionMartial(card));
        assert.equal(profileOf.maneuver, 'attack', id);
        assert.equal(profileOf.range, 'reach', id);
    }
});

const cantrips = cards.filter(card => tagsOf(card).includes('rank.cantrip'));

test('every cantrip costs at most 1 Mana and at most 1 Stamina (SPEC: a 0 SP / 0 MP card is not a cantrip; owner 2026-11-22: up to 1 MP)', () =>
{
    assert.ok(cantrips.length >= 24, `found ${cantrips.length}`);
    for (const card of cantrips)
    {
        assert.ok(card.manaCost <= 1, card.id); // owner 2026-11-22: a cantrip may cost up to 1 MP (Gale Push 2026-11-19, Arcane Spark 2026-11-22)
        assert.ok(card.staminaCost <= 1, card.id);
    }
});

test('elemental and Divine cantrips retain school riders while Arcane schools keep their authored utility', () =>
{
    for (const card of cantrips)
    {
        const school = schoolOf(card);
        if (!school || school === 'lightning' || card.id === 'core.galePull')
        {
            continue; // Gale Pull (section 22) is Force by tag and moves rows instead of applying a status
        }
        if (school === 'alteration' || school === 'illusion')
        {
            // Owner ruling 2026-11-21: the four casters' defensive cantrips (Arcane Ward, Glimmer Veil, Stone Sigil, Ashen Shell) are Alteration Block cantrips.
            const utility = {
                'core.manaSurge': 'restoreMana',
                'core.glimpse': 'draw',
                'core.wardingGlance': 'block',
                'core.moteShield': 'block',
                'core.arcaneWard': 'block',
                'core.glimmerVeil': 'block',
                'core.stoneSigil': 'block',
                'core.ashenShell': 'block',
            };
            assert.ok(utility[card.id], `${card.id}: named Arcane utility cantrip`);
            for (const effects of [card.effects, card.upgrade?.effects || card.effects])
            {
                assert.ok(
                    effects.some(effect => effect.op === utility[card.id] && effect.amount >= 1),
                    `${card.id}: actual Arcane utility`,
                );
            }
            continue;
        }
        for (const [grade, effects] of [['base', card.effects], ['upgrade', card.upgrade.effects]])
        {
            if (school === 'force')
            {
                // Force is a damage type, not a spell school; Gale Push explicitly carries Retreat.
                assert.equal(card.id, 'core.galePush', `${grade}: the authored Force cantrip`);
                for (const tag of ['school:force', 'retreat'])
                {
                    assert.ok(tagsOf(card).includes(tag), `${card.id} ${grade}: ${tag}`);
                }
                assert.deepEqual(effects.filter(effect => effect.op === 'moveEngagement'), [{
                    op: 'moveEngagement',
                    target: 'enemy',
                    bands: 1,
                }], `${grade}: inflict Retreat`);
                // Owner ruling 2026-11-28: Gale Push stores the 1 damage it plays at both grades.
                assert.deepEqual(effects.filter(effect => effect.op === 'damage'), [{
                    op: 'damage',
                    target: 'enemy',
                    amount: 1,
                }], `${grade}: the authored Force hit`);
                continue;
            }
            const found = (effects || []).filter(e =>
                e.op === 'applyStatus' && SCHOOL_STATUS[school].includes(e.status)
            );
            assert.ok(
                found.length && found.every(e => e.stacks >= 1),
                `${card.id} (${school}) ${grade}`,
            );
        }
    }
});

test('a cantrip upgrade can add +1 stack of its status, Retain or a draw', () =>
{
    for (
        const id of [
            'core.frostNip',
            'core.venomSpray',
            'core.mendingTouch',
            'core.cinderDart',
            'core.dawnFlame',
        ]
    )
    {
        const base = reg.cards.get(id);
        // `everyFamily` lists every eligible kind: a normal roll offers one option per family (#2932), so a 30-option probe would see one keyword, not Retain.
        const kinds = new Set();
        for (let seed = 1; seed <= 12; seed += 1)
        {
            for (
                const step of rollUpgradeOptions(base, [], 0, upgradeStepRng(seed, 'probe', 0), {
                    everyFamily: true,
                }, 30)
            )
            {
                kinds.add(step.k === 'fx' ? `fx:${step.fx}` : step.k);
            }
        }
        // Venom Spray already prints Venom 3, the most a card can usefully apply (cardUpgradeSteps ENGINE_STACK_CAPS), so it offers no +1 stack.
        if (id !== 'core.venomSpray')
        {
            assert.ok(kinds.has('stk'), `${id} offers +1 stack`);
        }
        assert.ok(kinds.has('fx:retain'), `${id} offers Retain`);
        assert.ok(kinds.has('fx:draw'), `${id} offers draw 1`);
    }
});

const attacks = cards.filter(card => card.type === 'attack' && card.id.startsWith('core.'));
const enemyStatuses = effects =>
    (effects || []).filter(e => e.op === 'applyStatus' && e.target !== 'self').map(e => e.status);
// A school-less attack draws from its camp: physical hits Bleed / Vulnerable / Weak, spells their own pressure statuses.
const CAMP_STATUS = {
    physical: ['bleed', 'vulnerable', 'weak', 'frail', 'venom'],
    spell: [
        'burn',
        'chill',
        'shock',
        'vulnerable',
        'weak',
        'frail',
        'magicVulnerable',
        'necroticBlight',
        'venom',
    ],
};

test('at least 30% of shipped attacks apply a status, and so do at least 30% of the non-cantrip ones', () =>
{
    const applies = card => (card.effects || []).some(e => e.op === 'applyStatus');
    assert.ok(attacks.filter(applies).length / attacks.length >= 0.3, 'all attacks');
    const plain = attacks.filter(card => !tagsOf(card).includes('rank.cantrip'));
    assert.ok(plain.filter(applies).length / plain.length >= 0.3, 'non-cantrip attacks');
});

test('each attack status matches its school or camp, at both grades', () =>
{
    for (const card of attacks)
    {
        const school = schoolOf(card);
        const camp = tagsOf(card).includes('camp:spell') ? 'spell' : 'physical';
        for (const [grade, effects] of [['base', card.effects], ['upgrade', card.upgrade?.effects]])
        {
            const applied = enemyStatuses(effects);
            if (school && SCHOOL_STATUS[school] && applied.length)
            {
                assert.ok(
                    applied.some(status => SCHOOL_STATUS[school].includes(status)),
                    `${card.id} ${grade}: ${applied} vs ${school}`,
                );
            }
            else
            {
                for (const status of applied)
                {
                    assert.ok(
                        CAMP_STATUS[camp].includes(status),
                        `${card.id} ${grade}: ${status} is not a ${camp} status`,
                    );
                }
            }
        }
    }
});

test('the riders added this wave keep both grades in step', () =>
{
    const RIDERS = {
        pommelStrike: 'weak',
        drivingThrust: 'bleed',
        hammerBlow: 'vulnerable',
        smite: 'regen',
        meteor: 'burn',
        ironbreaker: 'vulnerable',
        whirlwind: 'bleed',
    };
    for (const [id, status] of Object.entries(RIDERS))
    {
        const card = cards.find(row => row.id === `core.${id}`);
        for (const effects of [card.effects, card.upgrade.effects])
        {
            assert.ok(
                effects.some(e => e.op === 'applyStatus' && e.status === status && e.stacks >= 1),
                `${id} ${status}`,
            );
        }
        assert.ok(card.textTemplate.includes(`{${status}}`), `${id} face names ${status}`);
    }
    // Owner-authored Arcane Sweep replaces the base Chill rider with an area hit; its upgrade keeps Chill.
    const sweep = cards.find(row => row.id === 'core.cometLance');
    assert.deepEqual(
        sweep.effects,
        [{ op: 'damage', target: 'allEnemies', amount: 3 }],
        'Owner ruling 2026-11-28: the 1:1 area hit',
    );
    assert.deepEqual(sweep.upgrade.effects.filter(effect => effect.op === 'applyStatus'), [{
        op: 'applyStatus',
        target: 'enemy',
        status: 'chill',
        stacks: 2,
    }]);
    const hit = cards.find(row => row.id === 'core.hitAndRun');
    for (const effects of [hit.effects, hit.upgrade.effects])
    {
        assert.ok(effects.some(e => e.op === 'draw' && e.amount === 1));
    }
});
