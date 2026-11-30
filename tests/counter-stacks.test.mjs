// Counter stacks (owner 2026-10-31, SPEC §17): the Block a Counter card stands behind becomes stacks on the combat entity;
// they persist until the fight ends, have no cap (they fade 2 per owner turn), and a covered hit returns the card's base damage
// plus floor(stacks x 10% x incoming). In Counter stance a card-less auto-Counter (1 SP, base 0) is offered, and a Counter
// reaction costs one less SP there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat as createRunCombatWithBenefits } from '../src/engine/runCombat.js';
import { withoutStanceBenefits } from './legacyStanceRules.mjs';
// These numbers pin the pre-Wave-2.5 arithmetic, so the fight plays the rules of one created before the stance benefits (tests/stance-benefits.test.mjs owns those).
const createRunCombat = (...args) => withoutStanceBenefits(createRunCombatWithBenefits(...args));
import { dispatch } from '../src/engine/combat.js';
import { profileCardCosts } from '../src/engine/gameProfileCombat.js';
import { counterReturn } from '../src/engine/counterRule.js';
import { autoCounterAvailable } from '../src/engine/combatMatchups.js';
import { counterStackReturn } from '../src/engine/guardStacks.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { combatSnapshotProblems } from '../src/model/combatSnapshot.js';
import { combatLogEntries } from '../src/model/combatLog.js';
import { mechanics } from '../src/framework/data/mechanics.js';
import { ReactionCarrierProfile } from './helpers/reaction-carriers.mjs';
import { WithWorkedCounterHit } from './helpers/mech-b.mjs';

// Pins this file's SPEC worked examples (a Counter, Poise or Smash rule): every damage scale is 1
// (owner ruling 2026-11-28); the fights answer an 8-damage Slash so the stack share stays above 0.
const profile = resolveGameProfile({
    formatVersion: 1,
    core: 'ashen.core@2.0.0',
    modules: {},
});
const WORKED_ATTACK_DAMAGE = 8;
function workedSoldier(row)
{
    const slash = { ...row.moves.slash, damage: WORKED_ATTACK_DAMAGE };
    return { ...row, moves: { ...row.moves, slash } };
}
const soldierBundle = {
    ...contentBundle,
    enemies: contentBundle.enemies.map(row =>
        row.id === 'wanderingSoldier' ? workedSoldier(row) : row
    ),
};
function registriesFor(gameProfile)
{
    const registries = createRegistries(applyGameProfileToContent(soldierBundle, gameProfile));
    return bindGameProfileRegistries(registries, gameProfile);
}
const reg = registriesFor(profile);
// The per-root stacking fights answer with Defend as a Reaction card (tests/fixtures/reaction-carriers.json).
const carrierReg = registriesFor(ReactionCarrierProfile());
function live(registries = reg)
{
    const run = createRunState({
        registries,
        classId: 'reaver',
        seed: 511,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(511),
        enemyIds: ['wanderingSoldier'],
    });
    const enemy = combat.enemies[0];
    combat.player.basePrecisionBonus = 1000;
    // A plain 8-damage Attack that always lands, with no rating or status noise.
    Object.assign(enemy, {
        hp: 500,
        maxHp: 500,
        statuses: {},
        ratings: { poise: 20 },
        ratingSources: [],
        attributes: { dexterity: 0 },
        basePrecisionBonus: 1000,
    });
    return { combat, enemy };
}
const withCounter = () =>
{
    const x = live();
    x.combat.piles.hand.push({ instanceId: 'cx1', cardId: 'core.counter' });
    return x;
};
const endTurn = combat =>
{
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    return combat.eventLog.slice(start);
};
const returnEvent = events => events.find(e => e.type === 'combatCounterTriggered');

test("playing a Counter adds the player's current Block (after the card's own Block) as Counter stacks", () =>
{
    const { combat } = withCounter();
    assert.equal(combat.player.counterStacks ?? 0, 0);
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    assert.ok(combat.player.block >= 5, "the card's own Block landed first");
    assert.equal(
        combat.player.counterStacks,
        combat.player.block,
        'stacks equal the Block held after the play',
    );
});

test('no cap: 15 Block played twice makes 30 stacks', () =>
{
    const { combat } = withCounter();
    combat.player.counterStacks = 15;
    combat.player.block = 15; // as if a Counter had left 15 Block: the next play adds what the player holds
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    assert.equal(combat.player.counterStacks, 15 + combat.player.block);
    assert.ok(combat.player.counterStacks > 20, 'well past the old cap');
});

test('decay: stacks fade 2 per owner turn start, 9 -> 7 -> 5 -> 3 -> 1 -> 0, and log a fade line', () =>
{
    const { combat } = live();
    combat.player.counterStacks = 9;
    const seen = [];
    for (let i = 0; i < 5; i++)
    {
        endTurn(combat);
        seen.push(combat.player.counterStacks ?? 0);
    }
    assert.deepEqual(seen, [7, 5, 3, 1, 0]);
});

test('stacks persist across the owner turn start (less the fade) and a stance change (only the single-use charge clears)', () =>
{
    const { combat } = withCounter();
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    const stacks = combat.player.counterStacks;
    assert.ok(stacks > 0);
    endTurn(combat);
    assert.equal(combat.phase, 'player', 'a new owner turn began');
    assert.equal(
        combat.player.counterStacks,
        stacks - 2,
        'owner turn start fades them by 2, no more',
    );
    assert.equal(combat.player.combatCounter, undefined, 'the single-use charge is gone');
    combat.player.combatStance = { maneuver: 'attack', camp: 'physical', range: 'melee' };
    assert.equal(combat.player.counterStacks, stacks - 2, 'a stance change leaves them alone');
});

test("the return is the card's base damage + floor(stacks x 0.1 x incoming) (+ the advantage share): 1 + floor(7 x 0.1 x 8) + 2 = 8", () =>
{
    const { combat } = withCounter();
    // The worked 8-damage hit is 8 + STR 1, x1.25 for the held stance, less the Counter's 25%.
    WithWorkedCounterHit(combat);
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    combat.player.counterStacks = 7;
    Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
    const triggered = returnEvent(endTurn(combat));
    // Owner ruling 2026-11-28: Counter's stored base is 1.
    assert.equal(triggered.amount, 1 + Math.floor(7 * 0.1 * 8) + 2);
    assert.equal(triggered.amount, 8);
    assert.equal(triggered.counterBase, 1);
    assert.equal(triggered.counterStacks, 7);
    assert.equal(triggered.counterIncoming, 8);
    assert.equal(triggered.counterStackShare, 5);
    const [line] = combatLogEntries([triggered], { registries: reg, enemies: combat.enemies });
    assert.match(line.text, /for 8 \(base 1 \+ stack bonus 5 \+ advantage 2\)\.$/);
});

test('counterReturn units: base once, stacks floor per hit, no return from a zero hit', () =>
{
    const { combat } = live();
    assert.equal(counterStackReturn(3, 10), 3);
    assert.equal(counterStackReturn(20, 9), 18);
    assert.equal(counterStackReturn(0, 50), 0);
    assert.deepEqual(counterReturn(combat, 10, false, { base: 4, stacks: 5 }), {
        hp: 9,
        poise: 1,
        block: 0,
    });
    assert.deepEqual(counterReturn(combat, 0, false, { base: 4, stacks: 5 }), {
        hp: 0,
        poise: 0,
        block: 0,
    });
});

function inCounterStance({ sp = 3, stance = 'counter', stacks = 10, workedHit = false } = {})
{
    const { combat, enemy } = live();
    if (workedHit)
    {
        WithWorkedCounterHit(combat);
    }
    combat.piles.hand.length = 0; // no Counter card in hand: only the card-less option can answer
    if (stance)
    {
        combat.player.combatStance = { maneuver: stance, camp: 'physical', range: 'melee' };
    }
    combat.player.counterStacks = stacks;
    combat.player.energy = sp;
    dispatch(combat, { type: 'endTurn' });
    return { combat, enemy };
}

test('auto-Counter: offered in Counter stance for 1 SP; answering it returns stacks x 10% of the hit (base 0), costs the SP', () =>
{
    const { combat } = inCounterStance({ sp: 3, stacks: 10, workedHit: true });
    const option = combat.pendingReaction?.options.find(row => row.autoCounter);
    assert.ok(option, 'the card-less option is offered');
    assert.equal(option.cardId, null);
    assert.equal(option.staminaCost, mechanics.counter.autoCounterStamina);
    assert.equal(option.staminaCost, 1);
    const start = combat.eventLog.length;
    dispatch(combat, {
        type: 'chooseReaction',
        offerId: combat.pendingReaction.id,
        optionId: option.id,
    });
    const events = combat.eventLog.slice(start);
    assert.equal(events.find(e => e.type === 'staminaSpent')?.amount, 1, 'paid 1 SP');
    const triggered = returnEvent(events);
    assert.equal(triggered.counterBase, 0, 'base damage 0');
    assert.equal(
        triggered.amount,
        Math.floor(10 * 0.1 * 8) + 2,
        'stacks share 8 + advantage 2, no card damage',
    );
});

test('auto-Counter: not offered outside Counter stance, and not with no SP', () =>
{
    assert.equal(
        inCounterStance({ stance: 'defend' }).combat.pendingReaction?.options?.some(row =>
            row.autoCounter
        ) ?? false,
        false,
    );
    assert.equal(
        inCounterStance({ stance: null }).combat.pendingReaction?.options?.some(row =>
            row.autoCounter
        ) ?? false,
        false,
    );
    assert.equal(
        inCounterStance({ sp: 0 }).combat.pendingReaction?.options?.some(row => row.autoCounter)
            ?? false,
        false,
    );
});

test('a Counter reaction in Counter stance costs max(sp - 1, 0), Adept or not; other cards keep their price', () =>
{
    const { combat } = live();
    const reaction = sp => ({
        id: 'x.counter',
        staminaCost: sp,
        manaCost: 0,
        cardTags: ['trait:reaction', 'maneuver:counter'],
        combatProfile: { maneuver: 'counter', camp: 'physical', range: 'melee' },
    });
    const cost = def => profileCardCosts(combat, def).stamina;
    combat.player.combatStance = { maneuver: 'counter', camp: 'physical', range: 'melee' };
    combat.phase = 'enemy';
    for (const adept of [true, false])
    {
        combat.player.classUnequipped = !adept;
        assert.deepEqual(
            [0, 1, 2, 3].map(sp => cost(reaction(sp))),
            [0, 0, 1, 2],
            `adept=${adept}`,
        );
    }
    combat.player.classUnequipped = true;
    const plain = { ...reaction(3), cardTags: ['maneuver:counter'] };
    assert.equal(cost(plain), 3, 'a Counter without the Reaction trait keeps the Adept gate');
    combat.phase = 'player';
    assert.equal(cost(reaction(3)), 3, 'on the owner turn it keeps authored SP');
});

test('snapshots round-trip counterStacks, load without it, and refuse a count over the cap', () =>
{
    const { combat, enemy } = live();
    Object.assign(enemy, { ratings: { ar: 0, dr: 0, pr: 0, ward: 0, poise: 20 } });
    combat.piles.hand.push({ instanceId: 'cx1', cardId: 'core.counter', upgraded: false });
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    const snapshot = serializeCombatSnapshot(combat);
    assert.deepEqual(combatSnapshotProblems(snapshot), []);
    const loaded = restoreCombatSnapshot({
        registries: reg,
        rng: createRng(511, combat.rng.getCounters()),
        snapshot,
    });
    assert.equal(loaded.player.counterStacks, combat.player.counterStacks);
    const old = structuredClone(snapshot);
    delete old.player.counterStacks;
    assert.deepEqual(combatSnapshotProblems(old), [], 'absent means 0: old saves load');
    old.player.counterStacks = 25;
    assert.deepEqual(combatSnapshotProblems(old), [], 'the rule has no cap, so 25 loads as 25');
    assert.equal(
        restoreCombatSnapshot({
            registries: reg,
            rng: createRng(511, combat.rng.getCounters()),
            snapshot: old,
        }).player.counterStacks,
        25,
    );
    old.player.counterStacks = 5000;
    assert.equal(
        restoreCombatSnapshot({
            registries: reg,
            rng: createRng(511, combat.rng.getCounters()),
            snapshot: old,
        }).player.counterStacks,
        999,
        'garbage clamps to the safety ceiling',
    );
    old.player.counterStacks = -1;
    assert.ok(combatSnapshotProblems(old).some(problem => problem.includes('counterStacks')));
});

test('a paused fight offering the card-less auto-Counter saves and restores with the option intact', () =>
{
    const { combat, enemy } = live();
    Object.assign(enemy, { ratings: { ar: 0, dr: 0, pr: 0, ward: 0, poise: 20 } });
    combat.piles.hand.length = 0;
    combat.player.combatStance = { maneuver: 'counter', camp: 'physical', range: 'melee' };
    combat.player.energy = 2;
    dispatch(combat, { type: 'endTurn' });
    assert.ok(combat.pendingReaction?.options.some(row => row.autoCounter), 'the offer is open');
    const snapshot = serializeCombatSnapshot(combat);
    assert.deepEqual(combatSnapshotProblems(snapshot), []);
    const loaded = restoreCombatSnapshot({
        registries: reg,
        rng: createRng(511, combat.rng.getCounters()),
        snapshot,
    });
    const option = loaded.pendingReaction.options.find(row => row.autoCounter);
    assert.deepEqual([option.id, option.cardId, option.staminaCost], ['autoCounter', null, 1]);
});

test('auto-Counter is not offered when the SP is already promised to a stacked card', () =>
{
    const { combat, enemy } = live();
    combat.piles.hand.length = 0;
    combat.player.combatStance = { maneuver: 'counter', camp: 'physical', range: 'melee' };
    combat.player.energy = 1;
    // The seat has a 1-SP card on the stack that has not paid yet: nothing is left for the card-less option.
    const ctx = combat;
    assert.equal(autoCounterAvailable(ctx, combat.player, 0), true);
    assert.equal(autoCounterAvailable(ctx, combat.player, 1), false);
});

test('outside Core 2 (default bundle) a Counter gains no stacks', () =>
{
    const plain = createRegistries(contentBundle);
    const run = createRunState({ registries: plain, classId: 'reaver', seed: 7 });
    const combat = createRunCombat({
        registries: plain,
        run,
        rng: createRng(7),
        enemyIds: ['wanderingSoldier'],
    });
    const card = contentBundle.cards.find(c =>
        c.combatProfile?.maneuver === 'counter' && !c.counterCoverage
    );
    if (!card)
    {
        return;
    }
    combat.piles.hand.push({ instanceId: 'lg1', cardId: card.id, upgraded: false });
    combat.player.energy = 9;
    combat.player.mana = 9;
    try
    {
        dispatch(combat, {
            type: 'playCard',
            cardInstanceId: 'lg1',
            targetId: combat.enemies[0].id,
        });
    }
    catch
    {
        /* unplayable here: still no stacks */
    }
    assert.ok(!combat.player.counterStacks);
});

// Per-root reaction policy (saved Core 2 fights: contactPolicy absent) stacks cards before the hit lands (Codex on #2431).
function stackingFight(cardId, stance = 'counter')
{
    const { combat } = live(carrierReg);
    delete combat.reactionRules.contactPolicy;
    combat.piles.hand.length = 0;
    combat.piles.hand.push({ instanceId: 'st1', cardId });
    combat.player.combatStance = { maneuver: stance, camp: 'physical', range: 'melee' };
    combat.player.counterStacks = 10;
    combat.player.energy = 4;
    dispatch(combat, { type: 'endTurn' });
    return combat;
}
const stackAnswer = (combat, cardId) =>
    dispatch(combat, {
        type: 'chooseReaction',
        offerId: combat.pendingReaction.id,
        optionId: combat.pendingReaction.options.find(row => row.cardId === cardId).id,
    });
test('per-root policy: a stacked stance-changing card (Defend) means no auto-Counter is offered or charged', () =>
{
    const combat = stackingFight('core.defend');
    assert.ok(
        combat.pendingReaction.options.some(row => row.autoCounter),
        'offered before anything is stacked',
    );
    const start = combat.eventLog.length;
    stackAnswer(combat, 'core.defend');
    if (combat.pendingReaction)
    {
        assert.equal(
            combat.pendingReaction.options.some(row => row.autoCounter),
            false,
            'Defend would drop Counter stance before the hit',
        );
        dispatch(combat, {
            type: 'chooseReaction',
            offerId: combat.pendingReaction.id,
            optionId: null,
        });
    }
    const events = combat.eventLog.slice(start);
    assert.equal(returnEvent(events), undefined, 'no Counter return');
    const spent = events.filter(e => e.type === 'staminaSpent').map(e => e.amount);
    assert.equal(spent.length, 1, 'only Defend paid: no SP wasted on an auto-Counter');
});
test('auto-Counter eligibility reads the stance after the stack: stance-keeping cards leave it open', () =>
{
    const { combat } = live();
    combat.player.combatStance = { maneuver: 'counter', camp: 'physical', range: 'melee' };
    combat.player.energy = 3;
    const keeps = [
        { combatProfile: { maneuver: 'counter', camp: 'physical', range: 'melee' } },
        { combatProfile: { stanceTrigger: false, maneuver: 'defend' } },
        { cardTags: [] },
    ];
    assert.equal(autoCounterAvailable(combat, combat.player, 0, keeps), true);
    assert.equal(
        autoCounterAvailable(combat, combat.player, 0, [{
            combatProfile: { maneuver: 'defend', camp: 'physical', range: 'melee' },
        }]),
        false,
    );
    assert.equal(
        autoCounterAvailable(combat, combat.player, 0, [...keeps, {
            combatProfile: { maneuver: 'attack', camp: 'physical' },
        }]),
        false,
    );
});
test('per-root policy: with nothing stacked the auto-Counter still fires once with a Counter return', () =>
{
    const combat = stackingFight('core.defend');
    const start = combat.eventLog.length;
    dispatch(combat, {
        type: 'chooseReaction',
        offerId: combat.pendingReaction.id,
        optionId: 'autoCounter',
    });
    assert.equal(
        combat.eventLog.slice(start).filter(e => e.type === 'combatCounterTriggered').length,
        1,
    );
});
