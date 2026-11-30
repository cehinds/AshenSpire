// The card cost formula (owner decisions, 2026-10-12; SPEC §4.3a) and the stat-driven enemy SP pool (SPEC §4.6a):
//   SP = floor(S_sp / D), MP = floor(S_mp / P); both 0 → the larger side pays 1 (SP on a tie).
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { live, baseRegistries as fixCoreRegistries } from './helpers/fixcore-combat-rules.mjs';
import { cardPlayCosts } from '../src/engine/combat.js';
import { core2ActionPolicyEnabled } from '../src/model/core2ActionPolicy.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { applyAbilityGrade } from '../src/model/abilityGrades.js';
import {
    COST_CONFIG,
    cardCostBudget,
    applyActionCosts,
    multiHitSpFloor,
    multiHitFloorFor,
    branchHitCount,
    enemyPoolOf,
    enemyAttributesOf,
    isCostOptOut,
    ownRestoreFunds,
    validateCostConfig,
} from '../src/model/actionCosts.js';
import {
    MULTI_HIT_SP_FLOOR,
    COST_BUDGET,
    COST_TAGS,
    ENEMY_SP_ROW,
    ENEMY_SP_BANDS,
    ENEMY_BLIGHT_SHIFT,
} from '../src/content/actionCosts.js';
import { derivedStatRules } from '../src/content/derivedStats.js';
import * as Rounds from '../src/engine/combatRoundsAdapter.js';
import { createRunState } from '../src/model/state.js';
import { dispatch } from '../src/engine/combat.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { createRng } from '../src/engine/rng.js';

const registries = createRegistries(contentBundle);
const variant = ({ budget = {}, tags = {} } = {}) => ({
    ...COST_CONFIG,
    budget: { ...COST_CONFIG.budget, ...budget },
    tags: { ...COST_CONFIG.tags, ...tags },
});

// The owner's example (2026-10-12): "sword strike base damage 3, bladed, physical, slash, rank 0, all weight 1 →
// max(floor(6/20),1) = 1".
const SWORD_STRIKE = Object.freeze({
    id: 'swordStrike',
    type: 'attack',
    cost: 1,
    effects: [{ op: 'damage', target: 'enemy', amount: 3 }],
    tags: ['blade', 'camp:physical', 'damage:slashing'],
});

test('Persistent registers its lifetime metadata without changing the Precision grant budget', () =>
{
    assert.deepEqual(COST_TAGS['trait:persistent'], { weight: 0, side: 'sp' });
    const grant = {
        id: 'precisionGrant',
        type: 'skill',
        effects: [{ op: 'applyStatus', target: 'self', status: 'precision', stacks: 3 }],
        tags: [],
    };
    const plain = cardCostBudget(grant);
    const persistent = cardCostBudget({ ...grant, tags: ['trait:persistent'] });
    for (const field of ['sSp', 'sMp', 'sp', 'mp'])
    {
        assert.equal(persistent[field], plain[field], field);
    }
});

test("the Sword Strike fixture: the owner's example prices to S_sp 6, and 1 SP at D = 20 and at the shipped tunables", () =>
{
    const owner = variant({
        budget: { spDivisor: 20, damageWeight: 1, damageSteps: [] },
        tags: {
            blade: { weight: 1, side: 'sp' },
            'camp:physical': { weight: 1, side: 'sp' },
            'damage:slashing': { weight: 1, side: 'sp' },
        },
    });
    const example = cardCostBudget(SWORD_STRIKE, { rank: 0, config: owner });
    assert.equal(example.sSp, 6, '3 damage + bladed 1 + physical 1 + slash 1');
    assert.equal(example.sMp, 0);
    assert.deepEqual(
        [example.sp, example.mp],
        [1, 0],
        'floor(6/20) = 0, so the larger side (SP) pays 1',
    );
    const shipped = cardCostBudget(SWORD_STRIKE, { rank: 0 });
    assert.deepEqual(
        [shipped.sp, shipped.mp],
        [1, 0],
        'a basic attack costs 1 SP at the shipped tunables',
    );
    const halves = cardCostBudget(SWORD_STRIKE, {
        config: variant({ budget: { spDivisor: 2, damageWeight: 1, damageSteps: [] } }),
    });
    assert.equal(halves.sp, Math.floor(halves.sSp / 2), 'D is the divisor');
});

test('both sides 0: the larger side pays 1, SP on a tie', () =>
{
    const tiny = (tags) =>
        cardCostBudget(
            { id: 't', type: 'skill', cost: 1, effects: [], tags },
            {
                config: variant({
                    tags: { 'x:sp': { weight: 1, side: 'sp' }, 'x:mp': { weight: 2, side: 'mp' } },
                }),
            },
        );
    assert.deepEqual([tiny(['x:sp']).sp, tiny(['x:sp']).mp], [1, 0]);
    assert.deepEqual([tiny(['x:mp']).sp, tiny(['x:mp']).mp], [0, 1], 'the Mana side is larger');
    assert.deepEqual([tiny([]).sp, tiny([]).mp], [1, 0], 'a tie at 0 pays SP');
});

test('Exhaust never raises a cost: every priced card costs no more with Exhaust than without it', () =>
{
    for (const card of registries.cards.all())
    {
        if (isCostOptOut(card))
        {
            continue;
        }
        const faces = Array.isArray(card.gradeProfiles)
            ? [0, 1, 2, 3, 4, 5].map((r) => [applyAbilityGrade(card, r), r])
            : [[card, 0], [card, 2]];
        for (const [face, rank] of faces)
        {
            const keywords = (face.keywords || []).filter((k) => k !== 'exhaust');
            const without = cardCostBudget({ ...face, keywords }, { rank });
            const withIt = cardCostBudget(
                { ...face, keywords: [...keywords, 'exhaust'] },
                { rank },
            );
            assert.ok(
                withIt.sSp <= without.sSp && withIt.sMp <= without.sMp,
                `${card.id}@${rank}: Exhaust lowers the sums`,
            );
            assert.ok(
                withIt.sp + withIt.mp <= without.sp + without.mp,
                `${card.id}@${rank}: ${withIt.sp}/${withIt.mp} with Exhaust, ${without.sp}/${without.mp} without`,
            );
            assert.ok(
                withIt.sp <= without.sp || withIt.mp < without.mp,
                `${card.id}@${rank}: Exhaust buys no Stamina`,
            );
        }
    }
});

test('the SP/MP trade is monotonic: moving points from the Mana side to the Stamina side never lowers SP or raises MP', () =>
{
    const tags = {};
    for (let i = 0; i < 24; i++)
    {
        tags[`x:sp${i}`] = { weight: 1, side: 'sp' };
        tags[`x:mp${i}`] = { weight: 1, side: 'mp' };
    }
    const config = variant({ tags });
    for (const total of [1, 3, 5, 8, 12, 17, 24])
    {
        let prev = null;
        for (let spPoints = 0; spPoints <= total; spPoints++)
        {
            const card = {
                id: 'trade',
                type: 'skill',
                cost: 1,
                effects: [],
                tags: [
                    ...Array.from({ length: spPoints }, (_, i) => `x:sp${i}`),
                    ...Array.from({ length: total - spPoints }, (_, i) => `x:mp${i}`),
                ],
            };
            const out = cardCostBudget(card, { config });
            assert.equal(
                out.sSp + out.sMp,
                total,
                'fixture: the points only move between the sides',
            );
            if (prev)
            {
                assert.ok(
                    out.sp >= prev.sp,
                    `total ${total}, ${spPoints} on SP: SP ${prev.sp} → ${out.sp}`,
                );
                assert.ok(
                    out.mp <= prev.mp,
                    `total ${total}, ${spPoints} on SP: MP ${prev.mp} → ${out.mp}`,
                );
            }
            prev = out;
        }
    }
});

test('more damage, a higher rank, or another tag never lowers a cost', () =>
{
    const card = {
        id: 'm',
        type: 'attack',
        cost: 1,
        effects: [{ op: 'damage', target: 'enemy', amount: 4 }],
        tags: ['camp:physical', 'delivery:melee'],
    };
    let prev = cardCostBudget(card);
    for (const damage of [6, 12, 20, 30, 45])
    {
        const next = cardCostBudget({
            ...card,
            effects: [{ op: 'damage', target: 'enemy', amount: damage }],
        });
        assert.ok(next.sSp >= prev.sSp && next.sp >= prev.sp, `damage ${damage}`);
        prev = next;
    }
    for (let rank = 1; rank <= 9; rank++)
    {
        assert.ok(
            cardCostBudget(card, { rank }).sp >= cardCostBudget(card, { rank: rank - 1 }).sp,
            `rank ${rank}`,
        );
    }
    assert.ok(
        cardCostBudget({ ...card, tags: [...card.tags, 'maneuver:smash'] }).sp
            >= cardCostBudget(card).sp,
    );
});

test('the validator refuses a weight outside -3..3, a negative non-drawback, a bad side, and a non-positive divisor', () =>
{
    assert.doesNotThrow(() => validateCostConfig(COST_CONFIG));
    assert.throws(
        () => validateCostConfig(variant({ tags: { blade: { weight: 4, side: 'sp' } } })),
        /blade/,
    );
    assert.throws(
        () => validateCostConfig(variant({ tags: { blade: { weight: -1, side: 'sp' } } })),
        /only drawbacks/,
    );
    assert.throws(
        () => validateCostConfig(variant({ tags: { blade: { weight: 1, side: 'hp' } } })),
        /side/,
    );
    assert.throws(() => validateCostConfig(variant({ budget: { spDivisor: 0 } })), /spDivisor/);
    assert.throws(() => validateCostConfig({ ...COST_CONFIG, statusWeight: 1 }), /2\.\.3/);
    assert.throws(
        () => validateCostConfig(variant({ budget: { damageSteps: [5, 3] } })),
        /damageSteps/,
    );
    for (const [tag, row] of Object.entries(COST_TAGS))
    {
        if (row.weight < 0)
        {
            assert.ok(
                ['lifecycle.exhaust', 'lifecycle.ethereal'].includes(tag)
                    || tag.startsWith('drawback:'),
                tag,
            );
        }
    }
    assert.ok(Object.isFrozen(COST_BUDGET) && Object.isFrozen(COST_TAGS));
});

test('def.manaCost reaches the framework Mana cost, and a played spell spends it', () =>
{
    // A rank-2 grade: rank weighs on the Mana side, so it pays Mana (a cantrip at grade 0 pays Stamina only).
    const spell = resolveCard(registries, { cardId: 'cometFragment', abilityRank: 2 });
    assert.ok(spell.manaCost >= 1, 'fixture: a spell the formula prices with Mana');
    assert.equal(registries.framework.costProfile(spell).mana, spell.manaCost);
    assert.equal(registries.framework.costProfile(spell).stamina, spell.cost);
    const physical = resolveCard(registries, { cardId: 'strike' });
    assert.equal(
        registries.framework.costProfile(physical).mana,
        0,
        'a physical card pays no Mana',
    );
    // A grade rank's Mana is the formula's, not the authored grade's.
    const graded = resolveCard(registries, { cardId: 'cometFragment', abilityRank: 3 });
    assert.equal(
        registries.framework.costProfile(graded).mana,
        cardCostBudget(applyAbilityGrade(registries.cards.get('cometFragment'), 3), { rank: 3 }).mp,
    );
    // The rank is part of the cached face: each rank is priced on its own.
    assert.ok(resolveCard(registries, { cardId: 'cometFragment', abilityRank: 0 }) !== graded);
    assert.equal(
        applyActionCosts(spell, spell, { rank: 2 }).manaCost,
        spell.manaCost,
        'pricing a priced face again at its rank keeps its Mana',
    );
});

test('enemy SP comes from stats: ENEMY_SP_ROW on the attributes, blight shifted, plus equipment SP', () =>
{
    assert.equal(enemyPoolOf({}), ENEMY_SP_ROW.base, 'an enemy with no stats acts once');
    assert.equal(
        enemyPoolOf({ attributes: { dexterity: 4, constitution: 4, wisdom: 5, intelligence: 5 } }),
        ENEMY_SP_ROW.base + 1 + 1 + 1 + 1,
    );
    assert.equal(
        enemyPoolOf({ attributes: { dexterity: 3 } }),
        ENEMY_SP_ROW.base,
        'each attribute term is floored on its own',
    );
    assert.equal(enemyPoolOf({ equipmentSp: 2 }), ENEMY_SP_ROW.base + 2);
    assert.equal(enemyPoolOf({ equipmentSp: -9 }), 0, 'never below 0');
    // Blight (owner, 2026-10-13) lowers INT, WIS and DEX and raises STR and CON.
    const stats = { strength: 6, dexterity: 6, constitution: 2, wisdom: 5, intelligence: 5 };
    const shifted = enemyAttributesOf({ attributes: stats, blighted: true });
    for (const [id, shift] of Object.entries(ENEMY_BLIGHT_SHIFT))
    {
        assert.equal(shifted[id], Math.max(0, stats[id] + shift), id);
    }
    assert.ok(
        ENEMY_BLIGHT_SHIFT.intelligence < 0 && ENEMY_BLIGHT_SHIFT.wisdom < 0
            && ENEMY_BLIGHT_SHIFT.dexterity < 0,
    );
    assert.ok(ENEMY_BLIGHT_SHIFT.strength > 0 && ENEMY_BLIGHT_SHIFT.constitution > 0);
    assert.notEqual(
        enemyPoolOf({ attributes: stats, blighted: true }),
        enemyPoolOf({ attributes: stats }),
        'blight moves the pool',
    );
    // The enemy SP planner reads the same pool.
    for (const def of registries.enemies.all())
    {
        assert.equal(Rounds.enemyPool(def), enemyPoolOf(def), def.id);
    }
});

test('every enemy can afford its cheapest move: its pool covers the resolved (registry-tagged) move price', () =>
{
    // A caster's moves pick up camp:spell tags in the registry, which the action-cost table prices at 2 SP; a pool
    // below its cheapest move would leave the enemy planner one move it cannot validate (SPEC §4.6a).
    for (const def of registries.enemies.all())
    {
        const cheapest = Math.min(...Object.values(def.moves).map((move) => Rounds.moveSp(move)));
        assert.ok(
            cheapest <= enemyPoolOf(def),
            `${def.id}: cheapest move ${cheapest} SP, pool ${enemyPoolOf(def)} SP`,
        );
    }
});

test('every enemy lands in its SP band: minions 1-2, elites 2-3, bosses 3-4 (owner, 2026-10-13)', () =>
{
    const pools = new Map();
    for (const encounter of registries.encounters.all())
    {
        for (const id of encounter.enemies)
        {
            if (!pools.has(id))
            {
                pools.set(id, new Set());
            }
            pools.get(id).add(encounter.pool);
        }
    }
    let checked = 0;
    for (const def of registries.enemies.all())
    {
        assert.ok(def.attributes, `${def.id} has authored stats`);
        for (const pool of pools.get(def.id) || [])
        {
            const band = ENEMY_SP_BANDS[pool];
            if (!band)
            {
                continue;
            }
            const sp = enemyPoolOf(def);
            assert.ok(
                sp >= band[0] && sp <= band[1],
                `${def.id} (${pool}) has ${sp} SP, outside ${band[0]}-${band[1]}`,
            );
            checked++;
        }
    }
    assert.ok(checked >= 30, 'fixture: every shipped enemy is checked');
    for (const id of ['blightHound', 'blightedValkyrie'])
    {
        assert.equal(registries.enemies.get(id).blighted, true, `${id} is blighted`);
    }
});

// Owner decisions of 2026-10-12, second pass: rank counts on the Mana side of a magic card too; restored Mana and
// Stamina offset the card's own cost; Ethereal is a drawback; status stacks count (no cap by default).
test("a magic card's rank weighs on its Mana side as well as its Stamina side; a physical card's only on Stamina", () =>
{
    const spell = {
        id: 's',
        type: 'attack',
        cost: 1,
        effects: [{ op: 'damage', target: 'enemy', amount: 3 }],
        tags: ['camp:spell', 'school:fire'],
    };
    const blade = {
        id: 'b',
        type: 'attack',
        cost: 1,
        effects: [{ op: 'damage', target: 'enemy', amount: 3 }],
        tags: ['camp:physical', 'blade'],
    };
    const { rankWeight, rankWeightMp } = COST_BUDGET;
    assert.equal(
        cardCostBudget(spell, { rank: 2 }).sMp - cardCostBudget(spell, { rank: 0 }).sMp,
        2 * rankWeightMp,
    );
    assert.equal(
        cardCostBudget(spell, { rank: 2 }).sSp - cardCostBudget(spell, { rank: 0 }).sSp,
        2 * rankWeight,
    );
    assert.equal(
        cardCostBudget(blade, { rank: 2 }).sMp,
        0,
        'a physical card has no Mana side to raise',
    );
    for (let rank = 1; rank <= 5; rank++)
    {
        assert.ok(
            cardCostBudget(spell, { rank }).mp >= cardCostBudget(spell, { rank: rank - 1 }).mp,
            `rank ${rank}`,
        );
    }
});

// Generic derived restores still fund their own price. The paid entry spells
// opt into authored prices so restoring two Mana actually gains one after payment.
test('derived restores fund their price while authored recovery spells keep their gain', () =>
{
    const surge = {
        id: 'surge',
        type: 'skill',
        cost: 1,
        effects: [{ op: 'gainEnergy', amount: 2 }, { op: 'damage', target: 'enemy', amount: 30 }],
        tags: ['camp:physical', 'heavy'],
    };
    const out = cardCostBudget(surge);
    assert.equal(out.sp, Math.max(1, out.rawSp) + 2);
    assert.deepEqual({ ...out.funded }, { sp: 2, mp: 0 });
    for (const id of ['attune', 'emberCommunion'])
    {
        const card = resolveCard(registries, { cardId: id });
        assert.equal(card.manaCost, 1, `${id}: actual payment stays one Mana`);
        assert.equal(card.effects.find(e => e.op === 'restoreMana').amount, 2);
        assert.deepEqual(ownRestoreFunds(card), { stamina: 0, mana: 0 });
    }
});

test('Attune and Ember Communion pay one Mana and restore two through the real interpreter', () =>
{
    for (const [classId, cardId] of [['herald', 'emberCommunion'], ['starseer', 'attune']])
    {
        for (const start of [0, 1, 2])
        {
            const run = createRunState({ seed: 3, classId, registries });
            // The class staff is a Focus armament, which would take this Mana off (tests/focus-mana-discount.test.mjs):
            // price the printed 1 Mana with a non-Focus weapon in hand.
            run.loadout.sets.rightHand[0] = 'greatsword';
            run.loadout.sets.leftHand[0] = null;
            const combat = createRunCombat({
                registries,
                rng: createRng(3),
                run,
                enemyIds: ['wanderingSoldier'],
                settings: {},
            });
            combat.player.maxMana = Math.max(combat.player.maxMana, start + 2);
            combat.player.mana = start;
            combat.piles.hand.push({ instanceId: `paid-${cardId}`, cardId, upgraded: false });
            const play = () =>
                dispatch(combat, { type: 'playCard', cardInstanceId: `paid-${cardId}` });
            if (start === 0)
            {
                assert.throws(play, /Not enough Stamina or Mana/);
            }
            else
            {
                play();
            }
            const played = combat.eventLog.some(e =>
                e.type === 'cardPlayed' && e.cardInstanceId === `paid-${cardId}`
            );
            assert.equal(played, start > 0, `${cardId}: one Mana is required`);
            assert.equal(
                combat.player.mana,
                start ? start + 1 : 0,
                `${cardId}: paid cast gains exactly one net Mana`,
            );
        }
    }
});

test('Ethereal is a drawback: it never raises a cost', () =>
{
    assert.ok(COST_TAGS['lifecycle.ethereal'].weight < 0);
    for (const card of registries.cards.all())
    {
        if (isCostOptOut(card) || Array.isArray(card.gradeProfiles))
        {
            continue;
        }
        const keywords = (card.keywords || []).filter((k) => k !== 'ethereal');
        const plain = cardCostBudget({ ...card, keywords }),
            ethereal = cardCostBudget({ ...card, keywords: [...keywords, 'ethereal'] });
        assert.ok(
            ethereal.sSp <= plain.sSp && ethereal.sp + ethereal.mp <= plain.sp + plain.mp,
            card.id,
        );
    }
});

test('status stacks count: with no cap (the default), every stack adds the status weight', () =>
{
    assert.equal(COST_CONFIG.statusStackCap, null);
    const bleed = (stacks) =>
        cardCostBudget({
            id: 'x',
            type: 'skill',
            cost: 1,
            effects: [{ op: 'applyStatus', target: 'enemy', status: 'bleed', stacks }],
            tags: ['camp:physical'],
        }).sSp;
    assert.equal(bleed(5) - bleed(1), 4 * COST_CONFIG.statusWeight);
    const capped = { ...COST_CONFIG, statusStackCap: 2 };
    assert.equal(
        cardCostBudget(
            {
                id: 'x',
                type: 'skill',
                cost: 1,
                effects: [{ op: 'applyStatus', target: 'enemy', status: 'bleed', stacks: 5 }],
                tags: ['camp:physical'],
            },
            { config: capped },
        ).sSp,
        bleed(2),
        'a configured cap still applies',
    );
    assert.throws(() => validateCostConfig({ ...COST_CONFIG, statusStackCap: 0 }), /stack cap/);
});

// Owner decisions of 2026-10-13: "basic ones are 2sp" (a smash or sweep at rank 0 costs at least 2 SP; a higher rank has
// no floor), "poise and base damage ... for smashes and AoE for sweeps but normal damage", "All smashes deal poise damage".
const maneuverFaces = (tag, source = registries) =>
    source.cards.all()
        .filter((card) => !isCostOptOut(card) && (card.tags || []).includes(tag))
        .flatMap((card) => (Array.isArray(card.gradeProfiles)
            ? [0, 1, 2, 3].map((abilityRank) => ({
                card,
                ref: { cardId: card.id, abilityRank },
                rank: abilityRank,
            }))
            : [1, 2, 3, 4].map((r) => ({ card, ref: { cardId: card.id, rank: r }, rank: r - 1 })))
        );

test('every base (rank 0) smash and sweep costs at least 2 SP; a higher rank has no floor', () =>
{
    for (const tag of ['maneuver:smash', 'maneuver:sweep'])
    {
        assert.equal(COST_CONFIG.maneuverFloors[tag], 2);
        for (const { card, ref, rank } of maneuverFaces(tag))
        {
            if (rank !== 0)
            {
                continue;
            }
            assert.ok(resolveCard(registries, ref).cost >= 2, `${card.id} at rank 0`);
        }
    }
    const light = {
        id: 'l',
        type: 'attack',
        cost: 1,
        effects: [{ op: 'damage', target: 'enemy', amount: 2 }],
        tags: ['maneuver:smash'],
    };
    assert.equal(cardCostBudget(light, { rank: 0 }).sp, 2, 'the floor lifts a light smash');
    assert.equal(cardCostBudget(light, { rank: 1 }).sp, 1, 'no floor above rank 0');
    assert.equal(
        applyActionCosts({ ...light, cost: 0 }, light, { rank: 0 }).cost,
        1,
        'an authored upgrade that lowers the cost lowers the floor',
    );
});

// Shipped smashes keep a fixed price, so this fixture lets the formula price them again.
const SMASH_TAG = 'maneuver:smash';
const MIN_SMASH_FACES = 30;

const smashIds = new Set(
    registries.cards.all()
        .filter((card) => (card.tags || []).includes(SMASH_TAG))
        .map((card) => card.id),
);

function formulaPriced(card)
{
    if (!smashIds.has(card.id))
    {
        return card;
    }
    const { costRule, ...priced } = card;
    return priced;
}

const formulaSmashRegistries = createRegistries({
    ...contentBundle,
    cards: contentBundle.cards.map(formulaPriced),
});

test('all smashes deal Poise damage: only absent authored Poise gains the fallback; the face says it', () =>
{
    const base = COST_BUDGET.smashPoiseBase;
    assert.ok(base > 0);
    const faces = maneuverFaces(SMASH_TAG, formulaSmashRegistries);
    assert.ok(faces.length >= MIN_SMASH_FACES, 'fixture: every smash at ranks 0-3');
    for (const { card, ref } of faces)
    {
        const def = resolveCard(formulaSmashRegistries, ref);
        const poise = def.effects.filter((e) =>
            e.op === 'poiseDamage' && typeof e.amount === 'number'
        ).reduce((sum, e) => sum + e.amount, 0);
        assert.ok(
            poise > 0,
            `${card.id} ${JSON.stringify(ref)} retains positive authored or fallback Poise`,
        );
        assert.match(
            def.textTemplate,
            /\{poiseDamage\}/,
            `${card.id}: the face names its Poise damage`,
        );
    }
    const smash = {
        id: 's',
        type: 'attack',
        cost: 1,
        effects: [
            { op: 'damage', target: 'enemy', amount: 40 },
            { op: 'poiseDamage', target: 'enemy', amount: 5 },
        ],
        tags: ['camp:physical', 'maneuver:smash'],
    };
    const out = applyActionCosts(smash, smash);
    assert.ok(out.cost >= 2);
    assert.equal(
        out.effects.find((e) => e.op === 'damage').amount,
        Math.round(40 * COST_BUDGET.twoCostMultiplier),
        'damage scales',
    );
    assert.equal(
        out.effects.find((e) => e.op === 'poiseDamage').amount,
        Math.round(5 * COST_BUDGET.twoCostMultiplier),
        'its own Poise scales without another fallback',
    );
    const absent = {
        ...smash,
        effects: smash.effects.filter(effect => effect.op !== 'poiseDamage'),
    };
    const fallback = applyActionCosts(absent, absent);
    assert.equal(fallback.effects.filter(effect => effect.op === 'poiseDamage').length, 1);
    assert.equal(
        fallback.effects.find(effect => effect.op === 'poiseDamage').amount,
        base,
        'absent Poise receives the fallback once',
    );
});

test('a sweep pays for its area: its damage is unscaled at 2 SP, its other riders scale', () =>
{
    const sweep = {
        id: 'w',
        type: 'attack',
        cost: 1,
        effects: [
            { op: 'damage', target: 'allEnemies', amount: 6 },
            { op: 'block', target: 'self', amount: 5 },
        ],
        tags: ['camp:physical', 'maneuver:sweep'],
    };
    const out = applyActionCosts(sweep, sweep);
    assert.ok(out.cost >= 2, 'a base sweep costs 2');
    assert.equal(out.effects.find((e) => e.op === 'damage').amount, 6, 'normal damage');
    assert.equal(
        out.effects.find((e) => e.op === 'block').amount,
        Math.round(5 * COST_BUDGET.twoCostMultiplier),
        'Block scales',
    );
    for (const { card, ref } of maneuverFaces('maneuver:sweep'))
    {
        const def = resolveCard(registries, ref);
        if (def.cost < 2)
        {
            continue;
        }
        const authored = Array.isArray(card.gradeProfiles)
            ? applyAbilityGrade(card, ref.abilityRank)
            : card;
        const dmg = (d) =>
            d.effects.filter((e) => e.op === 'damage' && typeof e.amount === 'number').map((e) =>
                e.amount
            );
        if (ref.rank === undefined || ref.rank === 1)
        {
            assert.deepEqual(dmg(def), dmg(authored), `${card.id} ${JSON.stringify(ref)}`);
        }
    }
});

test('cantrip training classification adds no resource budget or cost', () =>
{
    for (
        const card of [SWORD_STRIKE, {
            ...SWORD_STRIKE,
            tags: ['camp:spell', 'source:spell', 'damage:arcane'],
        }]
    )
    {
        const before = cardCostBudget(card, { rank: 0 });
        const after = cardCostBudget(
            { ...card, tags: [...card.tags, 'rank.cantrip'] },
            { rank: 0 },
        );
        assert.deepEqual(
            [after.sSp, after.sMp, after.sp, after.mp],
            [before.sSp, before.sMp, before.sp, before.mp],
        );
    }
});

test('multi-hit floor: 1 SP per hit unless the card costs mana or has finesse, counted per branch (owner, 2026-10-25)', () =>
{
    const card = (hits, extra = {}) => ({
        id: 'flurry',
        type: 'attack',
        cost: 1,
        effects: [{ op: 'damage', target: 'enemy', amount: 1, hits }],
        tags: ['blade', 'camp:physical'],
        ...extra,
    });
    // The derived price never carries the floor: legacy and co-op prices are unchanged and nothing scales with it.
    assert.equal(
        cardCostBudget(card(3)).sp,
        cardCostBudget(card(1)).sp,
        'the derived cost ignores the hit count',
    );
    assert.equal(multiHitSpFloor(card(1)), 0);
    assert.equal(multiHitSpFloor(card(3)), 3, '3 hits cost 3 SP');
    assert.equal(multiHitSpFloor(card(6)), 6, 'no cap');
    assert.equal(
        multiHitSpFloor(card(3, { tags: ['blade', 'finesse'] })),
        2,
        'finesse: max(hits - 1, 1)',
    );
    assert.equal(multiHitSpFloor(card(2, { tags: ['blade', 'finesse'] })), 1);
    assert.equal(
        multiHitSpFloor(card(5, { manaCost: 1 })),
        3,
        'a Mana multi-hit: max(hits - 2, 1)',
    );
    assert.equal(
        multiHitSpFloor(card(3, { manaCost: 1, tags: ['finesse'] })),
        1,
        'Mana and finesse: the larger offset',
    );
    assert.deepEqual(MULTI_HIT_SP_FLOOR, {
        baseOffset: 0,
        finesseOffset: 1,
        manaOffset: 2,
        minimum: 1,
    }, 'the offsets are JSON config');
    assert.equal(
        multiHitFloorFor(
            4,
            { finesse: true },
            { baseOffset: 0, finesseOffset: 3, manaOffset: 2, minimum: 1 },
        ),
        1,
        'a config variant is read, not a literal',
    );
    assert.equal(
        multiHitSpFloor({
            ...card(1),
            effects: [
                { op: 'damage', target: 'enemy', amount: 1 },
                { op: 'damage', target: 'enemy', amount: 1 },
            ],
        }),
        2,
        'two unguarded damage effects on one target are two hits',
    );
    const staggered = { p: 'hasStatus', of: 'target', status: 'staggered' };
    assert.equal(
        multiHitSpFloor({
            ...card(1),
            effects: [
                { op: 'damage', target: 'enemy', amount: 10, if: { p: 'not', pred: staggered } },
                { op: 'damage', target: 'enemy', amount: 25, if: staggered },
            ],
        }),
        0,
        'an either/or pair is one hit',
    );
    assert.equal(
        branchHitCount([
            { op: 'damage', target: 'enemy', hits: 6 },
            {
                op: 'damage',
                target: 'enemy',
                hits: 6,
                if: { p: 'hasStatus', of: 'self', status: 'prepared' },
            },
        ]),
        6,
        'a guarded bonus volley is its own branch',
    );
});

test('Core 2 prices multi-hit cards per hit; legacy keeps its price and no profile scales damage with the floor', () =>
{
    const legacy = createRegistries(contentBundle);
    const damageOf = (def) => def.effects.filter((e) => e.op === 'damage').map((e) => e.amount);
    // [card, legacy SP, legacy MP, Core 2 paid SP]: Executioner's 10/25 is one hit; Thousand Cuts' prepared volley is
    // its own branch (6, not 12); Twinblade Flurry costs Mana, so its three hits floor at max(3 - 2, 1) = 1 and its
    // derived 2 SP stands. Whirling Guard's three area hits cost 3 SP in Core 2 (owner, 2026-10-25).
    for (
        const [id, legacySp, legacyMp, core2Sp] of [
            ['executioner', 2, 0, 2],
            ['thousandCutsRogue', 2, 0, 6],
            ['twinbladeFlurry', 2, 1, 2],
            ['whirlingGuard', 2, 0, 3],
        ]
    )
    {
        const old = resolveCard(legacy, { cardId: id });
        assert.deepEqual(
            [old.cost, old.manaCost || 0],
            [legacySp, legacyMp],
            `${id}: legacy price unchanged`,
        );
        const combat = live();
        assert.ok(core2ActionPolicyEnabled(combat), 'the fixture is a Core 2 fight');
        combat.piles.hand.push({ instanceId: 'probe', cardId: id });
        assert.equal(cardPlayCosts(combat, 'probe').stamina, core2Sp, `${id}: Core 2 price`);
        const core = resolveCard(fixCoreRegistries, { cardId: id });
        assert.deepEqual(
            damageOf(core),
            damageOf(resolveCard(createRegistries(contentBundle), { cardId: id })),
            `${id}: the floor never scales damage`,
        );
        assert.deepEqual(
            damageOf(old),
            damageOf(resolveCard(createRegistries(contentBundle), { cardId: id })),
            `${id}: legacy damage unchanged`,
        );
    }
});
