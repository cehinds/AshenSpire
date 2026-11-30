// W25 step 1: no upgrade is offered that changes a shown number and nothing the engine does.
// Probe: every shipped Core card, plain and after its authored upgrade, every rolled option played against the card before it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { play, outcome, registries } from './helpers/upgrade-probe.mjs';
import { profile } from './helpers/fixcore-combat-rules.mjs';
import { nextUpgradeOptions } from '../src/model/cardUpgradeLimits.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { createRegistries } from '../src/model/registries.js';
import { contentBundle } from '../src/content/index.js';

const nativeCustomIds = new Set(
    profile.content.cards.filter(card => card.id.startsWith('custom.')).map(card => card.id),
);
const ids = registries.cards.all().filter((c) =>
    c.id.startsWith('core.') || nativeCustomIds.has(c.id)
).map((c) => c.id);
// Ramp upgrades act from the second play, and Hexmark's contest fails in the single-play harness: a single play cannot show them.
const RAMP = new Set(['core.flick', 'core.brace', 'core.temperedEdge', 'core.hexmark']);
// Menu steps whose effect is not in the single play (end of turn, start of the next fight, a trait): tests/w25-upgrade-menu.test.mjs proves each in the engine.
// Dropping Ethereal acts at the end of a turn the card stays in hand, and stopping a rising cost acts from the second play:
// tests/card-cost-balance.test.mjs proves both in the engine.
// Recurring repeats a self buff on the following turn; the real two-turn proof below owns that behavior.
const DEFERRED = new Set([
    'retain',
    'innate',
    'holdOne',
    'reaction',
    'unethereal',
    'steady',
    'cleanse',
    'recurring',
]);
// A run-long `attr` step (+1 INT/WIS) changes no single play: it acts when the deck loads into a fight. tests/w25-live-stats-run-bonus.test.mjs
// ('the run-long +1 INT applies to the effective attributes, the ratings, the sheet and a fight') proves it there.
const isDeferred = (step) => (step.k === 'fx' && DEFERRED.has(step.fx)) || step.k === 'attr';
const PER_CARD = 14;
// A damage-type step (#2920) changes the physical type the hit is dealt as, shown in the played card's tags; a neutral target
// takes the same damage whatever the type, so the single play shows it through that `damage:<type>` tag instead.
const damageTagOf = (played) =>
    (played.ev.find((e) => e.type === 'cardPreparing')?.cardTags || []).filter((t) =>
        t.startsWith('damage:')
    ).join();

// Owner ruling 2026-11-28: damage plays 1:1, so a +1 never rounds away and every rank offers an effective +1.
const PROPOSAL_RANKS = [
    4,
    5,
];
test('damage proposals offer an effective +1 at every rank and keep other riders', () =>
{
    const run = createRunState({ registries, classId: 'reaver', seed: 511 });
    const plusOne = { k: 'dmg', n: 1 };
    const options = card =>
        nextUpgradeOptions(run, card, registries.cards.get(card.cardId), registries, 40, {
            everyFamily: true,
            noAuthored: true,
        });
    const withPlusOne = card =>
        play(card.cardId, { ...card, upgraded: true, upgradeSteps: [plusOne] });
    for (const rank of PROPOSAL_RANKS)
    {
        const instance = { instanceId: 'probe-1', cardId: 'core.strike', rank };
        assert.ok(
            options(instance).some(step => step.k === 'dmg' && step.n === 1),
            `rank ${rank} offers +1`,
        );
        assert.notEqual(
            outcome(withPlusOne(instance)),
            outcome(play(instance.cardId, instance)),
            `rank ${rank}: +1 changes the hit`,
        );
    }
    const multi = options({
        instanceId: 'probe-1',
        cardId: 'core.whirlwind',
        rank: PROPOSAL_RANKS[0],
    });
    assert.ok(multi.some(step => step.k === 'hits'));
    assert.ok(multi.some(step => step.k === 'poise'));
});

test('every rolled upgrade option changes what the card does when played', () =>
{
    const noOps = [];
    const runs = new Map();
    let checked = 0;
    for (const id of ids)
    {
        const base = registries.cards.get(id);
        const classId =
            { reaver: 'reaver', starseer: 'starseer', rogue: 'rogue', herald: 'herald' }[base.class]
            || 'reaver';
        for (const lead of [[], base.upgrade ? [{ k: 'authored' }] : null])
        {
            if (lead === null)
            {
                continue;
            }
            if (!runs.has(classId))
            {
                runs.set(
                    classId,
                    createRunState({
                        registries,
                        classId,
                        seed: 511,
                        profileMeta: {
                            gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } },
                        },
                    }),
                );
            }
            const run = runs.get(classId);
            const inst = {
                instanceId: 'probe-1',
                cardId: id,
                rank: 4,
                ...(lead.length ? { upgraded: true, upgradeSteps: lead } : { upgraded: false }),
            };
            const options = nextUpgradeOptions(run, inst, base, registries, 40, {
                noAuthored: true,
                everyFamily: true,
            })
                .filter((step) => !isDeferred(step)).slice(0, PER_CARD);
            // The card before the option depends only on the card, its lead and the field, so it is played once per field.
            const beforeByField = new Map();
            for (const step of options)
            {
                checked += 1;
                // A second-target step can only show itself with a second enemy on the field.
                const opts = {
                    classId,
                    ...(step.k === 'fx' && step.fx === 'target'
                        ? { enemies: ['wanderingSoldier', 'wanderingSoldier'] }
                        : {}),
                };
                const field = JSON.stringify(opts);
                if (!beforeByField.has(field))
                {
                    beforeByField.set(field, play(id, inst, opts));
                }
                const playedBefore = beforeByField.get(field);
                const playedAfter = play(id, {
                    ...inst,
                    rank: step.nextRank ?? inst.rank,
                    rarityOverride: step.nextRarity,
                    upgraded: true,
                    upgradeSteps: [...lead, step],
                }, opts);
                const typeShown = step.k === 'tag' && step.damage && !step.damageSchool
                    && damageTagOf(playedAfter) === `damage:${step.damage}`
                    && damageTagOf(playedAfter) !== damageTagOf(playedBefore);
                if (outcome(playedAfter) === outcome(playedBefore) && !typeShown && !RAMP.has(id))
                {
                    noOps.push(`${id}${lead.length ? '+' : ''} ${JSON.stringify(step)}`);
                }
            }
        }
    }
    assert.ok(checked > 600, `probe checked ${checked} options`);
    assert.deepEqual(noOps, []);
});

// The kinds the single play above skips (owner, 2026-11-20: probe them too). Each is played the way it acts: Retain and
// dropping Ethereal at the end of a turn the card stays in hand, Innate in the opening hand, a steady cost on the second
// play, Reaction and hold-one in the card the engine reads (their timing is proven in tests/w25-upgrade-menu.test.mjs).
// Core refreshes the hand at the end of a turn (it goes back to the draw pile and a new hand is drawn), so a plain card
// may come back by chance: over several seeds a Retain card is always in hand and a plain one is not.
function endTurnPile(cardId, steps, seed = 511)
{
    const run = createRunState({
        registries,
        classId: 'reaver',
        seed,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(seed),
        enemyIds: ['wanderingSoldier'],
    });
    for (const pile of Object.values(combat.piles))
    {
        pile.length = 0;
    }
    combat.piles.hand.push({
        instanceId: 'probe-1',
        cardId,
        ...(steps.length ? { upgraded: true, upgradeSteps: steps } : { upgraded: false }),
    });
    combat.player.hp = combat.player.maxHp = 999;
    for (let i = 0; i < 40; i += 1)
    {
        combat.piles.draw.push({ instanceId: `f${i}`, cardId: 'core.strike', upgraded: false });
    }
    dispatch(combat, { type: 'endTurn' });
    // Decline any Reaction the enemy turn offers, so the turn reaches the next draw.
    for (let i = 0; combat.pendingReaction && i < 20; i += 1)
    {
        dispatch(combat, {
            type: 'chooseReaction',
            offerId: combat.pendingReaction.id,
            optionId: null,
        });
    }
    return Object.entries(combat.piles).find(([, pile]) =>
        pile.some((card) => card.instanceId === 'probe-1')
    )?.[0] || 'gone';
}
function openingHand(cardId, steps)
{
    const run = createRunState({
        registries,
        classId: 'reaver',
        seed: 511,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    run.deck = [
        {
            instanceId: 'probe-1',
            cardId,
            ...(steps.length ? { upgraded: true, upgradeSteps: steps } : { upgraded: false }),
        },
        ...Array.from({ length: 24 }, (_, i) => ({
            instanceId: `f${i}`,
            cardId: 'core.strike',
            upgraded: false,
        })),
    ];
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(511),
        enemyIds: ['wanderingSoldier'],
    });
    return combat.piles.hand.some((card) => card.instanceId === 'probe-1');
}

test('every deferred option (Retain, Innate, hold one, Reaction, drop Ethereal, steady cost, Recurring) changes what the engine does or reads', () =>
{
    const faults = [];
    let checked = 0;
    for (const id of ids)
    {
        const base = registries.cards.get(id);
        const inst = { instanceId: 'probe-1', cardId: id, rank: 4, upgraded: false };
        const steps = nextUpgradeOptions(
            { seed: 7, gameProfile: profile, rangePolicy: {} },
            inst,
            base,
            registries,
            40,
            { noAuthored: true, everyFamily: true },
        ).filter(isDeferred);
        for (const step of steps)
        {
            checked += 1;
            const label = `${id} ${JSON.stringify(step)}`;
            if (step.fx === 'retain' || step.fx === 'unethereal')
            {
                const seeds = [511, 512, 513, 514];
                const upgraded = seeds.map((seed) => endTurnPile(id, [step], seed)),
                    plain = seeds.map((seed) => endTurnPile(id, [], seed));
                const kept = step.fx === 'retain'
                    ? upgraded.every((pile) => pile === 'hand')
                    : !upgraded.includes('exhaust');
                if (!kept || JSON.stringify(upgraded) === JSON.stringify(plain))
                {
                    faults.push(label);
                }
            }
            else if (step.fx === 'innate')
            {
                if (!openingHand(id, [step]))
                {
                    faults.push(label);
                }
            }
            else
            {
                // Reaction, hold one and a steady cost: the card the engine reads (tags, effects, cost growth) changes.
                const read = (card) =>
                    JSON.stringify([card.tags, card.effects, card.costGrowth, card.keywords]);
                if (
                    read(resolveCard(registries, { ...inst, upgraded: true, upgradeSteps: [step] }))
                    === read(resolveCard(registries, inst))
                )
                {
                    faults.push(label);
                }
            }
        }
    }
    assert.ok(checked > 100, `probe checked ${checked} deferred options`);
    assert.deepEqual(faults, []);
});

test('Recurring registers the buff and reapplies it on the next player turn without another card play', () =>
{
    const inspect = steps =>
    {
        const run = createRunState({
            registries,
            classId: 'starseer',
            seed: 511,
            profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
        });
        const combat = createRunCombat({
            registries,
            run,
            rng: createRng(511),
            enemyIds: ['wanderingSoldier'],
        });
        for (const pile of Object.values(combat.piles))
        {
            pile.length = 0;
        }
        Object.assign(combat.player, {
            hp: 500,
            maxHp: 500,
            stamina: 20,
            maxStamina: 20,
            mana: 20,
            maxMana: 20,
        });
        combat.piles.hand.push({
            instanceId: 'recurring-proof',
            cardId: 'core.stormBlessing',
            upgraded: !!steps.length,
            upgradeSteps: steps,
        });
        dispatch(combat, {
            type: 'playCard',
            cardInstanceId: 'recurring-proof',
            targetId: 'player',
        });
        const initial = combat.player.statuses.dexterity?.stacks;
        const registered = combat.player.recurringBuffs?.length || 0;
        dispatch(combat, { type: 'endTurn' });
        assert.equal(combat.turn, 2);
        assert.equal(combat.phase, 'player');
        assert.equal(combat.eventLog.filter(event => event.type === 'cardPlayed').length, 1);
        return { initial, registered, next: combat.player.statuses.dexterity?.stacks };
    };
    assert.deepEqual(inspect([]), { initial: 1, registered: 0, next: 1 });
    assert.deepEqual(inspect([{ k: 'fx', fx: 'recurring' }]), {
        initial: 1,
        registered: 1,
        next: 2,
    });
});

test('no roll offers a dud: no run attribute, no rank down, no one enemy to all, no Reach to Melee', () =>
{
    for (const id of ids)
    {
        const base = registries.cards.get(id);
        for (let seed = 1; seed <= 6; seed += 1)
        {
            const steps = nextUpgradeOptions(
                { seed, gameProfile: profile, rangePolicy: {} },
                { instanceId: `d${seed}`, cardId: id, rank: 4, upgraded: false },
                base,
                registries,
                40,
                { noAuthored: true, everyFamily: true },
            );
            for (const step of steps)
            {
                const where = `${id} ${JSON.stringify(step)}`;
                assert.notEqual(step.k, 'attr', where);
                assert.notEqual(step.tag, 'rank.cantrip', where);
                assert.notEqual(step.tag, 'targeting:area', where);
                assert.notEqual(step.tag, 'range:melee', where);
            }
        }
    }
});

const RUN = { seed: 7, gameProfile: profile, rangePolicy: {} };
const kindsOf = (cardId, steps = []) =>
{
    const base = registries.cards.get(cardId);
    const inst = {
        instanceId: 'k1',
        cardId,
        rank: 4,
        ...(steps.length ? { upgraded: true, upgradeSteps: steps } : { upgraded: false }),
    };
    return nextUpgradeOptions(RUN, inst, base, registries, 30, {
        noAuthored: true,
        everyFamily: true,
    });
};

test('a Smash card is never offered a Poise step, and its authored upgrade keeps the Poise number the engine ignores', () =>
{
    for (
        const id of [
            'core.hammerBlow',
            'core.stunningBlow',
            'core.skullsplitter',
            'core.ironbreaker',
            'core.rendingSmash',
        ]
    )
    {
        assert.equal(kindsOf(id).some((s) => s.k === 'poise'), false, id);
        const card = registries.cards.get(id);
        const poise = (effects) => effects.find((e) => e.op === 'poiseDamage').amount;
        assert.equal(
            poise(card.upgrade.effects),
            poise(card.effects),
            `${id} authored Poise matches the base`,
        );
    }
});

test('Venom Spray upgrade does not raise Venom past the engine cap of 3', () =>
{
    const card = registries.cards.get('core.venomSpray');
    assert.equal(card.upgrade.effects.find((e) => e.status === 'venom').stacks, 3);
    assert.ok(
        card.upgrade.effects.find((e) => e.op === 'damage').amount
            > card.effects.find((e) => e.op === 'damage').amount,
    );
});

test('a rank-down is only offered on a card that pays Mana, and no option moves a card to Ranged', () =>
{
    for (const id of ['core.hammerBlow', 'core.whirlwind', 'core.feint', 'core.backstep'])
    {
        const base = registries.cards.get(id);
        if (!base)
        {
            continue;
        }
        const offered = kindsOf(id).some((s) => s.tag === 'rank.cantrip');
        if (!(base.manaCost > 0))
        {
            assert.equal(offered, false, `${id} pays no Mana`);
        }
    }
    for (const id of ids)
    {
        for (const step of kindsOf(id))
        {
            assert.notEqual(step.tag, 'range:ranged', id);
            assert.notEqual(step.tag, 'maneuver:ranged', id);
        }
    }
});

import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import { primeAccuracyRolls } from './accuracyFixture.mjs';
import { resolveCard } from '../src/model/registries.js';

// A magic weapon's Smith tier raises its spells (PR), not only the physical Strike.
function spellDamage(itemTier, registry = registries)
{
    const run = createRunState({
        registries: registry,
        classId: 'starseer',
        seed: 511,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    if (itemTier)
    {
        run.itemUpgradeLevels = { 'armament/boneSceptre': itemTier };
    }
    const combat = createRunCombat({
        registries: registry,
        run,
        rng: createRng(511),
        enemyIds: ['wanderingSoldier'],
    });
    const inst = { instanceId: 'p1', cardId: 'core.spark', upgraded: false };
    for (const pile of Object.values(combat.piles))
    {
        pile.length = 0;
    }
    combat.piles.hand.push(inst);
    for (const e of combat.enemies)
    {
        Object.assign(e, { hp: 500, maxHp: 500, block: 0, persistentPoise: { value: 0, max: 80 } });
    }
    combat.player.stamina = combat.player.maxStamina = 20;
    combat.player.mana = 20;
    primeAccuracyRolls(combat, { count: 3 });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'playCard', cardInstanceId: 'p1', targetId: combat.enemies[0].id });
    return combat.eventLog.slice(start).find((e) => e.type === 'damageDealt').amount;
}
// Owner, 2026-11-17 (gear `statPoints`): a tier adds an attribute point split by the sceptre's weights, not PR, so a
// tier whose point lands on the lower of INT/WIS leaves PR = max(INT, WIS) alone; the ladder still raises the spell.
test('a fixed magic weapon tier raises spell damage when the profile grants tier attributes', () =>
{
    const current = [0, 1, 2, 3].map(tier => spellDamage(tier));
    assert.ok(
        current.every(amount => amount === current[0]),
        'current ranks do not add automatic gear attributes',
    );
    const custom = resolveGameProfile({
        formatVersion: 1,
        core: 'ashen.core@2.0.0',
        modules: {
            effects: profile.modules.effects,
            gear: { statPoints: { ...profile.modules.gear.statPoints, perRank: 1 } },
        },
    });
    const tierRegistry = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, custom)),
        custom,
    );
    const amounts = [0, 1, 2, 3].map(tier => spellDamage(tier, tierRegistry));
    assert.ok(
        amounts.every((amount, i) => i === 0 || amount >= amounts[i - 1])
            && amounts[3] > amounts[0],
        amounts.join(','),
    );
});
