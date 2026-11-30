// Core 2 Counter (owner ruling 2026-10-19, revised 2026-10-31, SPEC §17): return = the card's base damage + floor(stacks x 0.1 x incoming),
// Counter stacks being the Block the Counter was played behind; Poise = floor(0.2 x return); with advantage +floor(0.25 x incoming)
// return, Poise = floor(0.5 x return), +floor(0.25 x incoming) Block. Re-pinned 2026-10-31: the old floor(0.5 x incoming) share is gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { createRunState, enemyMoveDamage } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat as createRunCombatWithBenefits } from '../src/engine/runCombat.js';
import { withoutStanceBenefits } from './legacyStanceRules.mjs';
// These numbers pin the pre-Wave-2.5 arithmetic, so the fight plays the rules of one created before the stance benefits (tests/stance-benefits.test.mjs owns those).
const createRunCombat = (...args) => withoutStanceBenefits(createRunCombatWithBenefits(...args));
import { dispatch } from '../src/engine/combat.js';
import { counterReturn, counterBeats } from '../src/engine/counterRule.js';
import { expandedEnemyMove, enemyMoveCarrier } from '../src/engine/combatCardTactics.js';
import { legacyGearProfile } from './helpers/legacy-gear.mjs';
import { WithWorkedCounterHit } from './helpers/mech-b.mjs';

// Pins this file's SPEC worked examples (a Counter, Poise or Smash rule); every damage and
// Block scale is 1 (owner ruling 2026-11-28). They predate weapon-type damage and armour Block.
const profile = legacyGearProfile(resolveGameProfile({
    formatVersion: 1,
    core: 'ashen.core@2.0.0',
    modules: { ...POISE_ON_MODULES },
}));
// The worked examples answer an 8-damage Slash and a 5-per-hit Scythe Pair, so the stack and
// advantage shares stay above 0 and Scythe Pair's first hit breaks the player's 2 Poise.
const WORKED_ATTACK_DAMAGE = 8;
const WORKED_SCYTHE_DAMAGE = 5;
function withMoveDamage(row, moveId, damage)
{
    return {
        ...row,
        moves: {
            ...row.moves,
            [moveId]: {
                ...row.moves[moveId],
                damage,
            },
        },
    };
}
const ENEMY_FIXTURES = {
    wanderingSoldier: row => withMoveDamage(row, 'slash', WORKED_ATTACK_DAMAGE),
    blightHound: row => ({ ...row, firstMove: 'lunge' }),
    cinderMantis: row => ({
        ...withMoveDamage(row, 'scythePair', WORKED_SCYTHE_DAMAGE),
        firstMove: 'scythePair',
    }),
    wyrmLord: row => ({ ...row, firstMove: 'tailSweep' }),
};
function fixtureRegistries(enemyId)
{
    const fixture = ENEMY_FIXTURES[enemyId];
    const enemies = contentBundle.enemies.map(row => row.id === enemyId ? fixture(row) : row);
    const bundle = { ...contentBundle, enemies };
    const registries = createRegistries(applyGameProfileToContent(bundle, profile));
    return bindGameProfileRegistries(registries, profile);
}
const regs = Object.fromEntries(Object.keys(ENEMY_FIXTURES).map(id => [id, fixtureRegistries(id)]));
const reg = regs.wanderingSoldier;
function live(enemyId = 'wanderingSoldier')
{
    const run = createRunState({
        registries: regs[enemyId],
        classId: 'reaver',
        seed: 511,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    const combat = createRunCombat({
        registries: regs[enemyId],
        run,
        rng: createRng(511),
        enemyIds: [enemyId],
    });
    // W25-F legacy fixture: these tests price the printed Counter costs; the spell cost rule (+1 MP) has its own tests (spell-costs-flux.test.mjs).
    delete combat.fixCoreRules?.spellCosts;
    delete combat.fixCoreRules?.elementFlux;
    // The worked 8-damage hit is 8 + STR 1, x1.25 for the held stance, less the Counter's 25%.
    WithWorkedCounterHit(combat);
    const enemy = combat.enemies[0];
    // The Counter's return is an attack with its own opposed roll, so the player needs the same flat Precision (below).
    combat.player.basePrecisionBonus = 1000;
    // A plain 8-damage Attack: no rating, status or Poise noise on either side of the exchange.
    Object.assign(enemy, {
        hp: 500,
        maxHp: 500,
        statuses: {},
        ratings: { poise: 20 },
        ratingSources: [],
        attributes: { dexterity: 0 },
        // FixCore hit rolls are opposed d20s (owner, 2026-10-19): a large flat Precision leaves only a natural 1 able to miss, so the exchange's hit lands.
        basePrecisionBonus: 1000,
    });
    combat.piles.hand.push({ instanceId: 'cx1', cardId: 'core.counter' });
    return { combat, enemy };
}
function exchange()
{
    const { combat, enemy } = live();
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
    assert.equal(enemy.intent.damage, 8);
    assert.equal(enemy.intent.combatProfile.maneuver, 'attack');
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    return { combat, enemy, events: combat.eventLog.slice(start) };
}

test('worked example: Attack 8 into Counter (4 damage, 0 stacks) gives return 6, Poise 3, Block +2; 9 stacks add floor(0.9 x 8) = 7', () =>
{
    const { combat } = live();
    // Re-pin (SPEC §17, 2026-10-31): base 4 + advantage floor(0.25 x 8) = 6, as the old half-share also read 6 with no stacks.
    assert.deepEqual(counterReturn(combat, 8, counterBeats(combat, 'attack'), { base: 4 }), {
        hp: 6,
        poise: 3,
        block: 2,
    });
    assert.deepEqual(counterReturn(combat, 8, counterBeats(combat, 'smash'), { base: 4 }), {
        hp: 6,
        poise: 3,
        block: 2,
    });
    assert.deepEqual(counterReturn(combat, 8, true, { base: 4, stacks: 9 }), {
        hp: 13,
        poise: 6,
        block: 2,
    }, '4 + floor(9 x 0.1 x 8) + 2');
});

test('without advantage (Sweep) the same 8 damage returns the base 4, Poise 0, adds no Block', () =>
{
    const { combat } = live();
    assert.equal(counterBeats(combat, 'sweep'), false);
    assert.deepEqual(counterReturn(combat, 8, counterBeats(combat, 'sweep'), { base: 4 }), {
        hp: 4,
        poise: 0,
        block: 0,
    });
    assert.deepEqual(counterReturn(combat, 9, false, { base: 4 }), { hp: 4, poise: 0, block: 0 });
    assert.deepEqual(counterReturn(combat, 10, false, { base: 4, stacks: 5 }), {
        hp: 9,
        poise: 1,
        block: 0,
    }, '4 + floor(5 x 0.1 x 10)');
    assert.deepEqual(counterReturn(combat, 0, true), { hp: 0, poise: 0, block: 0 });
});

test('live: the Counter adds 2 Block, then returns 8 damage and 4 Poise damage (7 stacks)', () =>
{
    const { enemy, events } = exchange();
    const gained = events.find(e => e.type === 'blockGained' && e.source === 'counter');
    assert.equal(gained.amount, 2);
    assert.equal(gained.total, 7);
    const taken = events.find(e => e.type === 'damageDealt' && e.targetId === 'player');
    assert.equal(taken.amount, 7);
    assert.equal(taken.blocked, 7);
    const returned = events.filter(e => e.type === 'damageDealt' && e.targetId === enemy.id);
    // The enemy's Poise absorbs a quarter of the 6 (SPEC §17 Poise); the return itself skips the chain's own stance multiplier.
    // Owner ruling 2026-11-28 (Counter base 1, Block 3): played behind 7 Block = 7 stacks,
    // so 1 + floor(0.7 x 8) + 2 = 8, Poise floor(0.5 x 8) = 4.
    assert.equal(returned.reduce((sum, e) => sum + e.hpLoss + e.poiseAbsorbed, 0), 8);
    const poise = events.find(e =>
        e.type === 'persistentPoiseChanged' && e.targetId === enemy.id && e.source === 'poiseDamage'
        && e.cardId === 'core.counter'
    );
    assert.equal(poise.spent, 4);
});

import { previewCard } from '../src/engine/combat.js';
test('the Counter card preview names the same return the live exchange deals (no attack-rating mismatch)', () =>
{
    const { combat, enemy } = live();
    const damage = previewCard(combat, 'cx1', enemy.id).values.find(row => row.op === 'damage');
    // Against the revealed 8-damage Attack (owner ruling 2026-11-28): 8 return damage
    // (1 + floor(0.7 x 8) + 2), less the enemy's Poise share.
    const receipt = damage.damageReceipt.hits[0];
    const workedReturn = 'base 1 + floor(7 stacks x 0.1 x 8) + floor(0.25 x 8)';
    assert.equal(receipt.incoming, 8, workedReturn);
    const protectedLoss = damage.damageReceipt.hits.reduce(
        (sum, hit) => sum + (hit.hpLoss ?? hit.hp ?? 0),
        0,
    );
    assert.equal(damage.totalDamage, 8, 'the face token reads the return');
    const { events } = exchange();
    const live6 = events.filter(e => e.type === 'damageDealt' && e.cardId === 'core.counter');
    assert.equal(live6.reduce((sum, e) => sum + e.hpLoss, 0), protectedLoss);
});

test('preview equals live against an enemy whose attack carries rating bonuses', () =>
{
    const { combat, enemy } = live();
    // Restore a real attacker: 8 base plus its rating bonus, so the incoming damage is not the printed 8.
    Object.assign(enemy, { ratings: { ar: 6, poise: 20 } });
    const damage = previewCard(combat, 'cx1', enemy.id).values.find(row => row.op === 'damage');
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    combat.player.block = 999;
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const events = combat.eventLog.slice(start);
    const returned = events.filter(e => e.type === 'damageDealt' && e.cardId === 'core.counter');
    assert.ok(returned.length, 'the Counter fired');
    assert.equal(
        returned.reduce((sum, e) => sum + e.hpLoss, 0),
        damage.damageReceipt.hits.reduce((sum, hit) => sum + (hit.hpLoss ?? hit.hp ?? 0), 0),
    );
});

import { profileCardCosts } from '../src/engine/gameProfileCombat.js';
import { cardPlayCosts } from '../src/engine/combat.js';
test('hand reactions use authored SP outside an enemy-turn matching stance', () =>
{
    const { combat } = live();
    const reaction = base => ({
        id: 'x.reaction',
        staminaCost: base,
        manaCost: 0,
        tags: ['trait:reaction', 'maneuver:attack'],
    });
    const plain = base => ({
        id: 'x.plain',
        staminaCost: base,
        manaCost: 0,
        tags: ['maneuver:attack'],
    });
    delete combat.player.combatStance;
    assert.deepEqual([0, 1, 2, 3].map(sp => profileCardCosts(combat, reaction(sp)).stamina), [
        0,
        1,
        2,
        3,
    ]);
    assert.deepEqual([0, 1, 2, 3].map(sp => profileCardCosts(combat, plain(sp)).stamina), [
        0,
        1,
        2,
        3,
    ]);
});

test('the real Counter pays authored SP on its own turn and arms after paying', () =>
{
    const { combat } = live();
    assert.equal(cardPlayCosts(combat, 'cx1').stamina, 1);
    combat.player.stamina = 1;
    const before = combat.player.stamina;
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    assert.equal(combat.player.stamina, before - 1);
    assert.ok(combat.player.combatCounter, 'the paid Counter still arms');
});

test('own-turn reaction and ordinary card previews preserve authored SP without a discount mark', () =>
{
    const { combat } = live();
    delete combat.player.combatStance;
    assert.equal(previewCard(combat, 'cx1').costShift, undefined);
    assert.equal(previewCard(combat, 'cx1').cost, 1);
    const strike = combat.piles.hand.find(row => row.cardId === 'core.strike');
    assert.equal(previewCard(combat, strike.instanceId).costShift, undefined);
});

test('Core: the Counter returns when damage gets through (no Poise: 8 into 7 Block, return still 8)', () =>
{
    const { combat, enemy } = live();
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    Object.assign(combat.player, { block: 5, persistentPoise: { value: 0, max: 0 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const events = combat.eventLog.slice(start);
    const taken = events.find(e => e.type === 'damageDealt' && e.targetId === 'player');
    assert.equal(taken.blocked, 7);
    assert.equal(taken.hpLoss, 1);
    const returned = events.filter(e => e.type === 'damageDealt' && e.cardId === 'core.counter');
    const returnedTotal = returned.reduce((sum, e) => sum + e.hpLoss + e.poiseAbsorbed, 0);
    assert.equal(returnedTotal, 8); // stacks rule: 1 + 5 + 2
});

import { profileDamageReceipt } from '../src/engine/gameProfileCombat.js';
test('a Core Counter return skips matching-stance and defensive-stance stages (Sweep target keeps 4)', () =>
{
    const { combat, enemy } = live();
    Object.assign(combat.player, {
        ratings: {},
        ratingSources: [],
        statuses: {},
        combatStance: { maneuver: 'counter', camp: 'physical', range: 'melee' },
    });
    enemy.combatStance = { maneuver: 'sweep', camp: 'physical', range: 'melee' };
    const carrier = {
        skipRatingBonus: true,
        counterReturnAttack: true,
        combatReaction: true,
        combatProfile: {
            camp: 'physical',
            maneuver: 'counter',
            damageType: 'slashing',
            range: 'melee',
            targeting: 'single',
        },
    };
    const incoming = base =>
        profileDamageReceipt(combat, combat.player, enemy, base, carrier).damageReceipt.hits[0]
            .incoming;
    assert.equal(incoming(4), 4);
    assert.equal(incoming(6), 6);
});

test('Counter played while already in Counter stance returns 9 in the worked example (8 stacks)', () =>
{
    const { combat, enemy } = live();
    combat.player.combatStance = { maneuver: 'counter', camp: 'physical', range: 'melee' };
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const returned = combat.eventLog.slice(start).filter(e =>
        e.type === 'damageDealt' && e.cardId === 'core.counter'
    );
    // Owner ruling 2026-11-28: in the stance, the card's 3 Block meets 5 Block the stance kept:
    // 8 stacks, 1 + floor(0.8 x 8) + 2 = 9.
    assert.equal(returned.reduce((sum, e) => sum + e.hpLoss + e.poiseAbsorbed, 0), 9);
});

test('multi-hit preview sums the hits one by one (sequential receipts) and equals the live return', () =>
{
    const { combat, enemy } = live('blightHound');
    // Select and fund the two-contact payload this receipt test exercises.
    Object.assign(enemy, { maxStamina: 2, stamina: 2 });
    const move = expandedEnemyMove(
        enemy,
        combat.registries.enemies.get(enemy.enemyId).moves.lunge,
        'lunge',
        combat,
    );
    enemy.intent = {
        ...enemy.intent,
        moveId: 'lunge',
        kind: move.intent,
        combatProfile: enemyMoveCarrier(enemy, move, 'lunge', combat).combatProfile,
        damage: enemyMoveDamage(enemy, move),
        hits: move.hits,
    };
    enemy.plannedMoves = [];
    Object.assign(enemy, { ratings: {}, persistentPoise: { value: 0, max: 0 } });
    Object.assign(combat.player, { block: 999, persistentPoise: { value: 20, max: 20 } });
    const damage = previewCard(combat, 'cx1', enemy.id).values.find(row => row.op === 'damage');
    const single =
        previewCard(combat, 'cx1', enemy.id).values.find(row => row.op === 'damage').totalDamage;
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    Object.assign(combat.player, { block: 999, persistentPoise: { value: 20, max: 20 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const events = combat.eventLog.slice(start);
    const taken = events.filter(e => e.type === 'damageDealt' && e.targetId === 'player');
    assert.equal(taken.length, 2, 'two hits land');
    const returned = events.filter(e => e.type === 'damageDealt' && e.cardId === 'core.counter');
    assert.ok(returned.length);
    assert.equal(
        returned.reduce((sum, e) => sum + e.hpLoss, 0),
        damage.damageReceipt.hits.reduce((sum, hit) => sum + (hit.hpLoss ?? hit.hp ?? 0), 0),
    );
    assert.equal(single, damage.totalDamage);
});

test('a covered hit that breaks Poise still gets its return once; the break then clears the Counter', () =>
{
    const { combat, enemy } = live();
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    Object.assign(combat.player, { block: 0, persistentPoise: { value: 1, max: 20 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const events = combat.eventLog.slice(start);
    assert.ok(
        events.some(e => e.type === 'poiseBroken' && e.targetId === 'player'),
        'the hit broke Poise',
    );
    const returned = events.filter(e => e.type === 'damageDealt' && e.cardId === 'core.counter');
    assert.ok(returned.length > 0, 'the return fired');
    assert.equal(returned.length, 1, 'once');
    assert.equal(combat.player.combatCounter, undefined, 'the break cleared the Counter');
});

test("a Core Counter return ignores the target's Vulnerable: 8 incoming (base 4, no stacks) returns exactly 6 before protection", () =>
{
    const { combat, enemy } = live();
    Object.assign(combat.player, { ratings: {}, ratingSources: [], statuses: {} });
    enemy.statuses = { vulnerable: { stacks: 2 } };
    enemy.persistentPoise = { value: 0, max: 0 };
    const carrier = {
        skipRatingBonus: true,
        counterReturnAttack: true,
        combatReaction: true,
        combatProfile: {
            camp: 'physical',
            maneuver: 'counter',
            damageType: 'slashing',
            range: 'melee',
            targeting: 'single',
        },
    };
    const receipt = profileDamageReceipt(
        combat,
        combat.player,
        enemy,
        counterReturn(combat, 8, true, { base: 4 }).hp,
        carrier,
    );
    assert.equal(receipt.damageReceipt.hits[0].incoming, 6);
    assert.equal(receipt.hpLoss, 6);
});

import { CounterPreviewAgainst } from '../src/engine/combatCounterPreview.js';
import { previewIntent } from '../src/engine/combat.js';
test('a per-hit Counter preview covers the current contact, while saved whole-root policy covers both', () =>
{
    const { combat, enemy } = live('cinderMantis');
    Object.assign(enemy, { ratings: {}, ratingSources: [], statuses: {} });
    combat.player.combatStance = { maneuver: 'counter', camp: 'physical', range: 'melee' };
    // Under stance-gated Poise mitigation (floor(0.5*damage)+1), 2 Poise breaks on hit 1 (cost 3); pin legacy poise here for the historical Counter policy test.
    combat.fixCoreRules = {
        ...structuredClone(combat.fixCoreRules),
        poise: {
            drain: 'prevented',
            breakRule: 'broken',
            brokenDamageMultiplier: 1,
            breakStatusStacks: 2,
        },
    };
    Object.assign(combat.player, {
        block: 0,
        statuses: {},
        ratings: {},
        ratingSources: [],
        persistentPoise: { value: 2, max: 20 },
    });
    assert.equal(enemy.intent.moveId, 'scythePair');
    const row = CounterPreviewAgainst(combat, enemy, previewIntent(combat, enemy.id));
    // Re-pin (SPEC §17, stacks rule): no Counter armed, so no base and no stacks: only the advantage share floor(0.25 x 5) = 1 returns, Poise floor(0.5 x 1) = 0.
    assert.equal(row.hits, 1);
    assert.equal(row.incoming, 5);
    assert.equal(row.hp, 1);
    assert.equal(row.poise, 0);
    assert.equal(row.block, 1);
    delete combat.reactionRules.contactPolicy;
    const historical = CounterPreviewAgainst(combat, enemy, previewIntent(combat, enemy.id));
    assert.equal(historical.hits, 2);
    assert.equal(
        historical.incoming,
        10,
        'Vulnerable from the Poise break lands only after hit 2 completes',
    );
    assert.equal(historical.hp, 2);
    assert.equal(historical.poise, 0);
    assert.equal(historical.block, 2);
});

const UNRESOLVED_MOVE_ID = 'test.noSuchMove';
const RAISED_INTENT_DAMAGE = 4;

test('a Counter preview of an unresolved move id prices the return from the intent damage', () =>
{
    const { combat, enemy } = live('cinderMantis');
    combat.player.combatStance = { maneuver: 'counter', camp: 'physical', range: 'melee' };
    const intent = { ...previewIntent(combat, enemy.id), moveId: UNRESOLVED_MOVE_ID };
    const row = CounterPreviewAgainst(combat, enemy, intent);
    enemy.intent.damage += RAISED_INTENT_DAMAGE;
    const raised = CounterPreviewAgainst(combat, enemy, intent);
    assert.ok(raised.incoming > row.incoming, 'a larger intent damage raises the priced hit');
});

test("the Counter preview carries the return's Poise damage and the Block it adds (8-damage attack, 7 stacks: Poise 4, Block +2)", () =>
{
    const { combat, enemy } = live();
    const damage = previewCard(combat, 'cx1', enemy.id).values.find(row => row.op === 'damage');
    // Owner ruling 2026-11-28: 1 + floor(0.7 x 8) + 2 = 8, Poise floor(0.5 x 8) = 4.
    assert.equal(damage.counterReturn.poise, 4);
    assert.equal(damage.counterReturn.block, 2);
    assert.equal(damage.counterReturn.hp, 8);
});

import { cardDetailHtml } from '../src/ui/components/card.js';
import { t } from '../src/ui/strings.js';
import { mechanics } from '../src/framework/data/mechanics.js';
import { combatHealthModel } from '../src/ui/models/CombatHealthModel.js';
import { withoutCounterStackDefaults } from './legacyHitRules.mjs';
import { fixCoreMechanics as shippedRules } from '../src/content/generated/fixCoreMechanics.js';
import { CounterStackPercent } from '../src/ui/models/CounterStackPercentModel.js';
test('the Counter help is profile-aware: Core 2 says what a stack returns, a fight before batch 5 keeps the Block-as-stacks wording, legacy keeps Block or Ward absorption', () =>
{
    const core = cardDetailHtml(reg, { cardId: 'core.counter' });
    assert.ok(
        core.includes(t('card.counter.help.stacks', { stackPercent: 10, stacks: 1 })),
        'Core reads the card-stack wording with its own grant',
    );
    assert.match(
        core,
        /Playing it grants 1 Counter\. Each covered hit that lands returns the card's damage plus 10% of that hit per Counter held/,
    );
    assert.doesNotMatch(core, /after full Block or Ward absorption/);
    const older = withoutCounterStackDefaults(() =>
        cardDetailHtml(reg, { cardId: 'core.counter' })
    );
    assert.ok(
        older.includes(t('card.counter.help.core', { stackPercent: CounterStackPercent() }))
            || /Counter coverage/.test(older),
        'a fight before batch 5 reads its own wording',
    );
    assert.match(
        t('card.counter.help.core', { stackPercent: CounterStackPercent() }),
        /10% of the incoming damage per Counter stack/,
    );
    assert.match(t('card.counter.help.legacy'), /after full Block or Ward absorption/);
    const legacyReg = createRegistries(contentBundle);
    const legacyCounter = contentBundle.cards.find(c =>
        c.combatProfile?.maneuver === 'counter' && !c.counterCoverage
    );
    if (legacyCounter)
    {
        assert.match(
            cardDetailHtml(legacyReg, { cardId: legacyCounter.id }),
            /after full Block or Ward absorption/,
        );
    }
});

test('Core card and health Counter copy share the configured percentage without float artifacts', () =>
{
    const original = shippedRules.counter.returnPerStack;
    try
    {
        shippedRules.counter.returnPerStack = 0.29;
        assert.match(
            cardDetailHtml(reg, { cardId: 'core.counter' }),
            /29% of that hit per Counter held/,
        );
        shippedRules.counter.returnPerStack = 0.304;
        assert.match(
            cardDetailHtml(reg, { cardId: 'core.counter' }),
            /30\.4% of that hit per Counter held/,
        );
    }
    finally
    {
        shippedRules.counter.returnPerStack = original;
    }
    // The Block-as-stacks wording of an earlier fight still follows mechanics.counter.stackFraction.
    const held = mechanics.counter.stackFraction;
    try
    {
        mechanics.counter.stackFraction = 0.29;
        assert.match(
            withoutCounterStackDefaults(() => cardDetailHtml(reg, { cardId: 'core.counter' })),
            /29% of the incoming damage per Counter stack/,
        );
        assert.match(
            combatHealthModel({ counterStacks: 1 }).badges.find(row => row.kind === 'counter').help,
            /29%/,
        );
        mechanics.counter.stackFraction = 0.304;
        assert.equal(CounterStackPercent(), 30.4);
    }
    finally
    {
        mechanics.counter.stackFraction = held;
    }
});

test('the Counter face token reads the return (8), not the post-protection HP loss', () =>
{
    const { combat, enemy } = live();
    const row = previewCard(combat, 'cx1', enemy.id).values.find(v => v.op === 'damage');
    // 1 + 5 + 2
    assert.equal(row.value, 8);
    assert.equal(row.totalDamage, 8);
    assert.deepEqual(row.hitDamages, [8]);
});

test('the Counter preview answers a covered Attack (8) but not an uncovered area Sweep (wyrmLord tailSweep)', () =>
{
    const sweep = live('wyrmLord');
    assert.equal(sweep.enemy.intent.moveId, 'tailSweep');
    const row = previewCard(sweep.combat, 'cx1', sweep.enemy.id).values.find(v =>
        v.op === 'damage'
    );
    assert.equal(row.counterReturn, undefined, 'no return previewed for an uncovered hit');
    const soldier = live();
    const soldierView = previewCard(soldier.combat, 'cx1', soldier.enemy.id);
    const soldierRow = soldierView.values.find(v => v.op === 'damage');
    assert.equal(soldierRow.counterReturn.hp, 8); // 1 + 5 + 2
});

test("multi-hit preview starts from the player after the Counter's own Block, so Poise breaks when live play breaks it", () =>
{
    const heavy = {
        ...contentBundle,
        enemies: contentBundle.enemies.map(row =>
            row.id === 'blightHound'
                ? {
                    ...row,
                    firstMove: 'lunge',
                    moves: { ...row.moves, lunge: { ...row.moves.lunge, damage: 7 } },
                }
                : row
        ),
    };
    const heavyReg = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(heavy, profile)),
        profile,
    );
    const run = createRunState({
        registries: heavyReg,
        classId: 'reaver',
        seed: 511,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    const combat = createRunCombat({
        registries: heavyReg,
        run,
        rng: createRng(511),
        enemyIds: ['blightHound'],
    });
    const enemy = combat.enemies[0];
    Object.assign(enemy, {
        hp: 500,
        maxHp: 500,
        statuses: {},
        ratings: {},
        ratingSources: [],
        persistentPoise: { value: 0, max: 0 },
        basePrecisionBonus: 1000,
    });
    combat.player.basePrecisionBonus = 1000; // opposed hit rolls (#2192): both the enemy's attack and the Counter's return must land
    combat.piles.hand.push({ instanceId: 'cx1', cardId: 'core.counter' });
    const poise = { value: 6, max: 20 };
    Object.assign(combat.player, {
        block: 0,
        statuses: {},
        ratings: {},
        ratingSources: [],
        persistentPoise: { ...poise },
    });
    const damage = previewCard(combat, 'cx1', enemy.id).values.find(row => row.op === 'damage');
    assert.ok(damage.counterReturn, 'the Counter return is previewed');
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    Object.assign(combat.player, { persistentPoise: { ...poise } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const returned = combat.eventLog.slice(start).filter(e =>
        e.type === 'damageDealt' && e.cardId === 'core.counter'
    );
    assert.equal(
        returned.reduce((sum, e) => sum + e.hpLoss + (e.poiseAbsorbed || 0), 0),
        damage.counterReturn.hp,
        'preview == live',
    );
});

function liveWith(cardId)
{
    const { combat, enemy } = live();
    combat.piles.hand.push({ instanceId: 'cy1', cardId });
    return { combat, enemy };
}

test('a spell Counter (frostCounter) previews its computed return with authored own-turn SP', () =>
{
    const { combat, enemy } = liveWith('frostCounter');
    const view = previewCard(combat, 'cy1', enemy.id);
    assert.ok(
        view.counterReturn?.hp > 0 && !view.counterReturn.uncovered,
        'owner 2026-10-19: a spell Counter with coverage returns',
    );
    assert.equal(view.costShift, undefined, 'own-turn reactions use their authored SP cost');
});

function playSpellCounter(enemyId = 'wanderingSoldier')
{
    const { combat, enemy } = live(enemyId);
    combat.piles.hand.push({ instanceId: 'cz1', cardId: 'frostCounter' });
    Object.assign(combat.player, { mana: 9, maxMana: 9 });
    const view = previewCard(combat, 'cz1', enemy.id);
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cz1' });
    Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    return { combat, enemy, view, events: combat.eventLog.slice(start) };
}

test('live: a spell Counter keeps the prepared stance, arms, is consumed, and its magical return equals the preview', () =>
{
    const { combat, view, events } = playSpellCounter();
    const triggered = events.find(e =>
        e.type === 'combatCounterTriggered' && e.cardId === 'frostCounter'
    );
    assert.ok(triggered, 'a covered attack triggers the spell Counter');
    assert.ok(
        events.some(e => e.type === 'combatCounterConsumed' && e.cardId === 'frostCounter'),
        'consumed',
    );
    assert.equal(combat.player.combatCounter?.charges ?? 0, 0, 'no charge left');
    const dealt = events.find(e => e.type === 'damageDealt' && e.cardId === 'frostCounter');
    assert.ok(
        events.some(e => e.type === 'attackHit' && e.cardId === 'frostCounter' && e.fixedDefense),
        'the return rolls to hit',
    );
    assert.equal(
        triggered.amount,
        dealt.damageReceipt.hits[0].incoming,
        'the receipt carries the Counter amount',
    );
    assert.ok(
        dealt.damageReceipt.hits[0].magical > 0 && dealt.damageReceipt.hits[0].physical === 0,
        'the return is a magical attack (PR, not AR)',
    );
    assert.equal(
        triggered.wardDamage,
        0,
        'Core fixes the return to HP and Poise (authored Ward/Flux do not add)',
    );
    assert.equal(triggered.amount, view.counterReturn.hp, 'preview == live HP return');
    assert.equal(triggered.poiseDamage, view.counterReturn.poise, 'preview == live Poise return');
});

test('a spell Counter plays into the prepared stance (not Counter stance), as before', () =>
{
    const { combat } = live();
    combat.piles.hand.push({ instanceId: 'cz2', cardId: 'frostCounter' });
    Object.assign(combat.player, { mana: 9, maxMana: 9 });
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cz2' });
    assert.equal(combat.player.combatStance.maneuver, 'prepared');
    assert.ok(combat.player.combatCounter, 'armed');
});

test('a spell Counter returns once per owner cycle (counterReturnSpent) and not against an uncovered attack', () =>
{
    const spent = live();
    spent.combat.piles.hand.push({ instanceId: 'cz3', cardId: 'frostCounter' });
    Object.assign(spent.combat.player, { mana: 9, maxMana: 9 });
    spent.combat.player.combatCounterReturnedCycle = spent.combat.player.combatOwnerCycle || 0;
    assert.equal(
        previewCard(spent.combat, 'cz3', spent.enemy.id).counterReturn?.uncovered,
        true,
        'already returned this cycle: no second return',
    );
    assert.equal(previewCard(spent.combat, 'cz3', spent.enemy.id).counterReturn?.hp, undefined);
    const wide = live('wyrmLord');
    wide.combat.piles.hand.push({ instanceId: 'cz4', cardId: 'frostCounter' });
    Object.assign(wide.combat.player, { mana: 9, maxMana: 9 });
    assert.equal(wide.enemy.intent.moveId, 'tailSweep');
    assert.deepEqual(previewCard(wide.combat, 'cz4', wide.enemy.id).counterReturn, {
        uncovered: true,
    }, 'tailSweep is Area: not covered');
    dispatch(wide.combat, { type: 'playCard', cardInstanceId: 'cz4' });
    dispatch(wide.combat, { type: 'setReactions', enabled: false });
    const start = wide.combat.eventLog.length;
    dispatch(wide.combat, { type: 'endTurn' });
    assert.equal(
        wide.combat.eventLog.slice(start).some(e => e.type === 'combatCounterTriggered'),
        false,
        'uncovered: no return',
    );
});

test('Core 2 fixed return is not rewritten by the legacy Impact edge (lowGuardRiposte poise stays 4, not doubled)', () =>
{
    const { combat, enemy } = liveWith('lowGuardRiposte');
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cy1' });
    Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const triggered = combat.eventLog.slice(start).find(e =>
        e.type === 'combatCounterTriggered' && e.cardId === 'lowGuardRiposte'
    );
    // Owner ruling 2026-11-28: 8 Block = 8 stacks, base 0: floor(0.8 x 8) + floor(0.25 x 8) = 8,
    // Poise floor(0.5 x 8) = 4 (an Impact doubling would read 8).
    assert.equal(triggered.amount, 8);
    assert.equal(triggered.poiseDamage, 4);
});

test('a zero-HP Counter grade (Crimson Reprisal rank 3) shows the computed Poise return, not its authored Poise rows', () =>
{
    const { combat, enemy } = live();
    combat.piles.hand.push({
        instanceId: 'cr1',
        cardId: 'progression-crimson-reprisal',
        abilityRank: 3,
    });
    const view = previewCard(combat, 'cr1', enemy.id);
    const rows = view.values.filter(row => row.op === 'poiseDamage');
    assert.ok(rows.length > 0, 'the grade authors Poise rows');
    // Re-pin (SPEC §17, stacks rule): the grade is HP 0 and leaves no Block, so no stacks: only the advantage share 2 returns, Poise floor(0.5 x 2) = 1.
    assert.equal(
        rows.reduce((sum, row) => sum + row.value, 0),
        1,
        'one computed Poise return (8 incoming -> 1)',
    );
});

test("the Counter's pre-hit Block honors the Unbreakable cap (29 Block, cap 30, +2 stops at 30)", () =>
{
    const { combat } = live();
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    Object.assign(combat.player, {
        block: 29,
        persistentPoise: { value: 20, max: 20 },
        statuses: { unbreakable: { stacks: 1 } },
    });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const gained = combat.eventLog.slice(start).find(e =>
        e.type === 'blockGained' && e.source === 'counter'
    );
    assert.equal(gained.total, 30, 'capped at 30, not 31');
    assert.equal(gained.amount, 1);
});

test('Counter preview grants capped Block like live: Unbreakable at 29/30 previews +1, not +2', () =>
{
    let { combat, enemy } = live();
    // The card's own 7 Block brings it to 29.
    Object.assign(combat.player, {
        block: 22,
        statuses: { unbreakable: { stacks: 1 } },
        persistentPoise: { value: 20, max: 20 },
    });
    const damage = previewCard(combat, 'cx1', enemy.id).values.find(row => row.op === 'damage');
    const fresh = live();
    combat = fresh.combat;
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    Object.assign(combat.player, {
        block: 29,
        statuses: { unbreakable: { stacks: 1 } },
        persistentPoise: { value: 20, max: 20 },
    });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const liveBlock = combat.eventLog.slice(start).filter(e =>
        e.type === 'blockGained' && e.source === 'counter'
    ).reduce((n, e) => n + e.amount, 0);
    assert.equal(liveBlock, 1);
    assert.equal(damage.counterReturn.block, liveBlock, 'preview == live');
});

import { cardFaceLines } from '../src/model/cardFaceText.js';
function faceAgainst12(cardId)
{
    const { combat, enemy } = live();
    combat.piles.hand.push({ instanceId: 'cf1', cardId });
    Object.assign(combat.player, { mana: 9, maxMana: 9 });
    enemy.intent.damage = 12;
    const view = previewCard(combat, 'cf1', enemy.id);
    const lines = cardFaceLines(view.resolvedDefinition, view, reg) || [];
    return { view, text: lines.map(line => line.html).join(' | ').replace(/<[^>]+>/g, '') };
}

test('the card face renders the computed return against a 12-damage Attack (core.counter, lowGuardRiposte)', () =>
{
    for (const cardId of ['core.counter', 'lowGuardRiposte'])
    {
        const { view, text } = faceAgainst12(cardId);
        const r = view.counterReturn;
        assert.ok(r, `${cardId}: return computed`);
        assert.match(text, new RegExp(`\\b${r.hp}\\b`), `${cardId}: HP return ${r.hp} on the face`);
        assert.doesNotMatch(
            text,
            /Poise/,
            `${cardId}: automatic Poise return is explained in inspection`,
        );
        if (r.advantaged && r.block > 0)
        {
            assert.doesNotMatch(
                text,
                /Block against it/,
                'automatic advantage reply stays in Counter inspection',
            );
        }
    }
});

test('Counters with authored coverage get eligibility-aware help and keep the coverage details', () =>
{
    const html = cardDetailHtml(regs.wanderingSoldier, { cardId: 'frostCounter' });
    assert.match(html, /Counter coverage:/);
    // frostCounter is a spell Counter that arms in Core (owner 2026-10-19), so the help promises the Core return.
    assert.match(html, /10% of that hit per Counter held/);
    assert.match(
        cardDetailHtml(regs.wanderingSoldier, { cardId: 'core.counter' }),
        /10% of that hit per Counter held/,
    );
    assert.doesNotMatch(
        html,
        /requires all damage and status pressure resisted|after all covered damage and status pressure is resisted/,
    );
});

test('the face lists only what live resolution delivers: no legacy Smash, Prone or zero-Poise lines on Core Counters', () =>
{
    for (
        const [cardId, rank] of [
            ['progression-crimson-reprisal', 3],
            ['lowGuardRiposte', undefined],
        ]
    )
    {
        const { combat, enemy } = live();
        combat.piles.hand.push({
            instanceId: 'cf2',
            cardId,
            ...(rank ? { abilityRank: rank } : {}),
        });
        enemy.intent.damage = 12;
        const view = previewCard(combat, 'cf2', enemy.id);
        const text = (cardFaceLines(view.resolvedDefinition, view, reg) || []).map(line =>
            line.html
        ).join(' | ').replace(/<[^>]+>/g, '');
        assert.ok(text.length > 0, `${cardId}: face builds`);
        assert.doesNotMatch(text, /against Smash|while Prone/, `${cardId}: ${text}`);
        assert.doesNotMatch(text, /\b0 Poise/, `${cardId}: ${text}`);
    }
});

test('preview follows live eligibility: every Counter that arms (spell Counters included) shows its return', () =>
{
    for (const cardId of ['frostCounter', 'core.counter', 'lowGuardRiposte'])
    {
        const { view } = faceAgainst12(cardId);
        assert.ok(view.counterReturn?.hp > 0, `${cardId} previews its return`);
    }
});

test('a revealed attack the Counter does not cover (wyrmLord tailSweep) shows no return at all, not the printed amount', () =>
{
    const { combat, enemy } = live('wyrmLord');
    assert.equal(enemy.intent.moveId, 'tailSweep');
    const view = previewCard(combat, 'cx1', enemy.id);
    assert.deepEqual(
        view.counterReturn,
        { uncovered: true },
        'the view marks the read uncovered (no computed return)',
    );
    const row = view.values.find(v => v.op === 'damage');
    assert.equal(row.totalDamage, 0, 'no printed return either');
    assert.equal(row.counterReturn, undefined);
});

test('Crimson Reprisal rank 3 leaves no orphaned condition line once the Core return zeroes its conditional row', () =>
{
    const { combat, enemy } = live();
    combat.piles.hand.push({
        instanceId: 'cf3',
        cardId: 'progression-crimson-reprisal',
        abilityRank: 3,
    });
    enemy.intent.damage = 12;
    const view = previewCard(combat, 'cf3', enemy.id);
    const text = (cardFaceLines(view.resolvedDefinition, view, reg) || []).map(line => line.html)
        .join(' | ').replace(/<[^>]+>/g, '');
    assert.doesNotMatch(text, /If HP lost[^|]*:\s*(\||$)/, text);
    assert.doesNotMatch(text, /If HP lost/, text);
});

function supportFace(enemyId, setup)
{
    const { combat, enemy } = live(enemyId);
    combat.piles.hand.push({ instanceId: 'cs1', cardId: 'lowGuardRiposte' });
    Object.assign(combat.player, { mana: 9, maxMana: 9 });
    setup?.(enemy);
    const view = previewCard(combat, 'cs1', enemy.id);
    return {
        view,
        text: (cardFaceLines(view.resolvedDefinition, view, regs[enemyId]) || []).map(line =>
            line.html
        ).join(' | ').replace(/<[^>]+>/g, ''),
    };
}

test('a support-only Core Counter (lowGuardRiposte) vs an uncovered revealed attack shows no return and no Prone bonus', () =>
{
    const { view, text } = supportFace('wyrmLord');
    assert.equal(view.counterReturn?.uncovered, true, 'the uncovered state is kept');
    assert.doesNotMatch(text, /Return|\bPoise\b|while Prone|against Smash/, text);
});

test('a support-only Core Counter vs a hidden intent keeps the authored payload; vs a covered attack shows the computed return', () =>
{
    const hidden = supportFace('wanderingSoldier', enemy =>
    {
        enemy.intent = null;
    });
    assert.equal(hidden.view.counterReturn, undefined, 'hidden: no computed return');
    assert.match(hidden.text, /Poise/, hidden.text);
    const covered = supportFace('wanderingSoldier');
    assert.ok(covered.view.counterReturn?.poise > 0 && !covered.view.counterReturn.uncovered);
    // 9 Block = 9 stacks (no cap): floor(0.9 x 8) + 2
    assert.match(covered.text, /Counter 9/, covered.text);
    assert.doesNotMatch(
        covered.text,
        /Poise/,
        'computed automatic reply stays in Counter inspection',
    );
});

test('a Counter already returned this owner cycle previews no return, and live agrees (once per cycle)', () =>
{
    const { combat, enemy } = live();
    combat.player.combatCounterReturnedCycle = combat.player.combatOwnerCycle || 0;
    const view = previewCard(combat, 'cx1', enemy.id);
    const row = view.values.find(r => r.op === 'damage');
    assert.equal(row.counterReturn, undefined, 'no computed return on the damage row');
    assert.equal(row.totalDamage, 0, 'the face token reads no return, like an uncovered hit');
    const text = (cardFaceLines(view.resolvedDefinition, view, reg) || []).map(line => line.html)
        .join(' | ').replace(/<[^>]+>/g, '');
    assert.doesNotMatch(text, /Counter \d|Return \d|Return damage/, text);
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
    Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    assert.equal(
        combat.eventLog.slice(start).filter(e =>
            e.type === 'damageDealt' && e.cardId === 'core.counter'
        ).length,
        0,
        'live returns nothing',
    );
    const fresh = live();
    const freshView = previewCard(fresh.combat, 'cx1', fresh.enemy.id);
    const freshRow = freshView.values.find(r => r.op === 'damage');
    assert.equal(
        freshRow.counterReturn.hp,
        8,
        'control: an unspent Counter previews 8 (1 + 5 + 2)',
    );
});

test('a Counter with several damage rows (rank-3 Guard Counter) previews the one computed return in one row, as live deals it', () =>
{
    const { combat, enemy } = live();
    combat.piles.hand.push({
        instanceId: 'g1',
        cardId: 'guardCounter',
        abilityRank: 3,
        upgraded: false,
    });
    combat.player.block = 5;
    const view = previewCard(combat, 'g1', enemy.id);
    const rows = view.values.filter(row => row.op === 'damage');
    assert.equal(rows.length, 2, 'the rank-3 card authors a base row and a conditional row');
    // The card's damage rows are its base return (2 with Block, owner ruling 2026-11-28) plus
    // the stacks share; one return, in one row.
    const rowTotal = rows.reduce((sum, row) => sum + row.totalDamage, 0);
    assert.equal(
        rowTotal,
        11,
        'exactly one return: 2 + floor(9 stacks x 0.1 x 8) + floor(0.25 x 8)',
    );
    assert.equal(
        rows.filter(row => row.counterReturn).length,
        1,
        'the computed return sits in exactly one row',
    );
    const text = (cardFaceLines(view.resolvedDefinition, view, reg) || []).map(line => line.html)
        .join(' | ').replace(/<[^>]+>/g, '');
    assert.match(text, /Counter 11/, text);
    assert.doesNotMatch(text, /Counter 2\b|Counter 0|If you have Block/, text);
    dispatch(combat, { type: 'playCard', cardInstanceId: 'g1' });
    Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const returned = combat.eventLog.slice(start).filter(e =>
        e.type === 'damageDealt' && e.targetId === enemy.id
    );
    const liveTotal = returned.reduce((sum, e) => sum + e.hpLoss + (e.poiseAbsorbed || 0), 0);
    assert.equal(liveTotal, 11, 'live deals the same single return');
});

test("a Counter armed after this cycle's return was spent gains no live Block and previews no Block (control: unset gains 2)", () =>
{
    const run = spent =>
    {
        const { combat, enemy } = live();
        dispatch(combat, { type: 'playCard', cardInstanceId: 'cx1' });
        Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
        if (spent)
        {
            combat.player.combatCounterReturnedCycle = combat.player.combatOwnerCycle || 0;
        }
        dispatch(combat, { type: 'setReactions', enabled: false });
        const start = combat.eventLog.length;
        dispatch(combat, { type: 'endTurn' });
        return combat.eventLog.slice(start).filter(e =>
            e.type === 'blockGained' && e.source === 'counter'
        );
    };
    assert.equal(run(false)[0]?.amount, 2);
    assert.equal(run(true).length, 0);
    const { combat, enemy } = live();
    combat.piles.hand.push({ instanceId: 'cf9', cardId: 'core.counter' });
    Object.assign(combat.player, { mana: 9, maxMana: 9 });
    combat.player.combatCounterReturnedCycle = combat.player.combatOwnerCycle || 0;
    const view = previewCard(combat, 'cf9', enemy.id);
    const lines = cardFaceLines(view.resolvedDefinition, view, reg) || [];
    const text = lines.map(line => line.html).join(' | ').replace(/<[^>]+>/g, '');
    assert.doesNotMatch(text, /Block against it/);
});

test('guardCounter rank 3: a spent or uncovered read leaves no Return line on the face; covered shows only the computed Return', () =>
{
    const face = (soldier, spent) =>
    {
        const { combat, enemy } = live(soldier ? 'wanderingSoldier' : 'wyrmLord');
        combat.piles.hand.push({ instanceId: 'gc3', cardId: 'guardCounter', abilityRank: 3 });
        Object.assign(combat.player, { mana: 9, maxMana: 9, block: 5 });
        if (spent)
        {
            combat.player.combatCounterReturnedCycle = combat.player.combatOwnerCycle || 0;
        }
        const view = previewCard(combat, 'gc3', enemy.id);
        const lines = cardFaceLines(view.resolvedDefinition, view, reg) || [];
        return lines.map(line => line.html).join(' | ').replace(/<[^>]+>/g, '');
    };
    assert.doesNotMatch(face(true, true), /Counter \d/, 'spent');
    assert.doesNotMatch(face(false, false), /Counter \d/, 'uncovered area Sweep');
    const covered = face(true, false);
    assert.match(covered, /Counter 11/); // 2 + 7 + 2
    assert.doesNotMatch(
        covered,
        /Counter \d+[^|]*\|[^|]*Counter \d+/,
        'covered: one Return row only',
    );
});

function armedThen(...cardIds)
{
    const { combat, enemy } = live();
    Object.assign(combat.player, { mana: 99, maxMana: 99, energy: 99 });
    const intent = structuredClone(enemy.intent);
    combat.piles.hand.push({ instanceId: 'ca0', cardId: 'frostCounter' });
    dispatch(combat, { type: 'playCard', cardInstanceId: 'ca0' });
    cardIds.forEach((cardId, i) =>
    {
        combat.piles.hand.push({ instanceId: `ca${i + 1}`, cardId });
        dispatch(combat, {
            type: 'playCard',
            cardInstanceId: `ca${i + 1}`,
            ...(cardId === 'core.evade' ? {} : { targetId: enemy.id }),
        });
    });
    // The extra cards' damage can re-roll the enemy's move; keep the 8-damage Attack the Counter covers.
    enemy.intent = intent;
    enemy.pendingStaminaLoss = 0;
    Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const events = combat.eventLog.slice(start);
    // An Evade card's stack cancels that Attack (owner, 2026-11-14: no hit roll), so only the other lines see it land.
    if (cardIds.includes('core.evade'))
    {
        assert.ok(
            events.some(e => e.type === 'attackMissed' && e.missReason === 'evaded'),
            'the enemy Attack was evaded',
        );
    }
    else
    {
        assert.ok(
            events.some(e => e.type === 'damageDealt' && e.targetId === 'player'),
            'the enemy Attack landed ',
        );
    }
    return events.filter(e => e.type === 'combatCounterTriggered' && e.cardId === 'frostCounter');
}

test('a spell Counter followed by a spell or maneuver does not return (any later card disarms it)', () =>
{
    assert.equal(armedThen().length, 1, 'control: the armed spell Counter returns');
    assert.equal(armedThen('emberDart').length, 0, 'frostCounter then emberDart: disarmed');
    assert.equal(
        armedThen('core.strike', 'emberDart').length,
        0,
        'frostCounter, strike, spell: not re-armed',
    );
    assert.equal(
        armedThen('core.evade').length,
        0,
        'frostCounter, Evade, enemy Attack: the Evade fallback does not keep it armed',
    );
});

test('live: a spell Counter returns once per owner cycle against two covered hits', () =>
{
    const { combat } = live('cinderMantis');
    Object.assign(combat.player, { mana: 99, maxMana: 99 });
    combat.piles.hand.push({ instanceId: 'cm1', cardId: 'frostCounter' });
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cm1' });
    Object.assign(combat.player, { block: 50, persistentPoise: { value: 20, max: 20 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const events = combat.eventLog.slice(start);
    assert.ok(
        events.filter(e => e.type === 'damageDealt' && e.targetId === 'player').length >= 2,
        'two hits landed',
    );
    assert.equal(
        events.filter(e => e.type === 'combatCounterTriggered' && e.cardId === 'frostCounter')
            .length,
        1,
    );
});

import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { combatSnapshotProblems } from '../src/model/combatSnapshot.js';
test('an armed spell Counter survives save: snapshot validates, restores armed, old saves without the card count still load', () =>
{
    const run = createRunState({
        registries: reg,
        classId: 'reaver',
        seed: 511,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    const combat = createRunCombat({
        registries: reg,
        run,
        rng: createRng(511),
        enemyIds: ['wanderingSoldier'],
    });
    Object.assign(combat.player, { mana: 9, maxMana: 9 });
    combat.piles.hand.push({ instanceId: 'cs1', cardId: 'frostCounter', upgraded: false });
    dispatch(combat, { type: 'playCard', cardInstanceId: 'cs1' });
    assert.ok(Number.isInteger(combat.player.combatCounter.armedAtCardCount));
    const snapshot = serializeCombatSnapshot(combat);
    assert.deepEqual(combatSnapshotProblems(snapshot), []);
    const loaded = restoreCombatSnapshot({
        registries: reg,
        rng: createRng(511, combat.rng.getCounters()),
        snapshot,
    });
    assert.deepEqual(loaded.player.combatCounter, combat.player.combatCounter);
    const old = structuredClone(snapshot);
    delete old.player.combatCounter.armedAtCardCount;
    assert.deepEqual(combatSnapshotProblems(old), [], 'optional for old saves');
    old.player.combatCounter.armedAtCardCount = -1;
    assert.ok(combatSnapshotProblems(old).some(p => p.includes('armedAtCardCount')));
});

test('Core: a spell Counter face with no revealed attack describes a return without inventing a fixed fraction', () =>
{
    const { combat } = live();
    combat.piles.hand.push({ instanceId: 'cq1', cardId: 'frostCounter' });
    combat.enemies[0].intent.damage = null;
    const view = previewCard(combat, 'cq1');
    const text = (cardFaceLines(view.resolvedDefinition, view, reg) || []).map(line => line.html)
        .join(' | ').replace(/<[^>]+>/g, '');
    assert.match(text, /Return damage and Poise/);
    // "Gain N Poise" is the Barrier line (owner, 2026-11-15); only a fixed Poise fraction of the return would be wrong here.
    assert.doesNotMatch(text, /(?<!Gain )\b\d+ Poise(?! and)|\d Ward damage/, text);
});

// A Core profile may override the stances module (engine/modules/stances/guide.md): omit prepared or counter.
function overrideLive(include)
{
    const custom = resolveGameProfile({
        formatVersion: 1,
        core: 'ashen.core@2.0.0',
        modules: { ...POISE_ON_MODULES, stances: { include } },
    });
    const registries = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, custom)),
        custom,
    );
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
    Object.assign(enemy, {
        hp: 500,
        maxHp: 500,
        statuses: {},
        ratings: { poise: 20 },
        ratingSources: [],
        attributes: { dexterity: 0 },
        basePrecisionBonus: 1000,
    });
    combat.piles.hand.push({ instanceId: 'co1', cardId: 'frostCounter' });
    Object.assign(combat.player, { mana: 9, maxMana: 9 });
    return { combat, enemy, registries };
}
for (
    const [name, include] of [
        ['prepared', ['attack', 'smash', 'defend', 'counter', 'sweep']],
        ['counter', ['attack', 'smash', 'defend', 'sweep', 'prepared']],
    ]
)
{
    test(`a Core profile whose stances omit ${name}: a spell Counter shows no return, no face text, and live never returns`, () =>
    {
        const { combat, enemy, registries } = overrideLive(include);
        const view = previewCard(combat, 'co1', enemy.id);
        assert.ok(
            view.counterReturn?.uncovered === true || !view.counterReturn,
            'no computed return promised',
        );
        assert.ok(!(view.counterReturn?.hp > 0), 'preview promises no return');
        const text = (cardFaceLines(view.resolvedDefinition, view, registries) || []).map(line =>
            line.html
        ).join(' | ').replace(/<[^>]+>/g, '');
        assert.doesNotMatch(text, /Return damage and Poise/);
        enemy.intent.damage = null;
        const bare = previewCard(combat, 'co1');
        assert.doesNotMatch(
            (cardFaceLines(bare.resolvedDefinition, bare, registries) || []).map(line => line.html)
                .join(' | ').replace(/<[^>]+>/g, ''),
            /Return damage and Poise/,
        );
        enemy.intent.damage = 8;
        dispatch(combat, { type: 'playCard', cardInstanceId: 'co1' });
        Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
        dispatch(combat, { type: 'setReactions', enabled: false });
        const start = combat.eventLog.length;
        dispatch(combat, { type: 'endTurn' });
        const events = combat.eventLog.slice(start);
        assert.ok(
            !events.some(e => e.type === 'combatCounterTriggered' && e.cardId === 'frostCounter'),
            'live deals no return',
        );
    });
}

import { setProfileStance } from '../src/engine/gameProfileCombat.js';
import { POISE_ON_MODULES } from './helpers/poise-on.mjs';
test('Many Forms: a retained Defend before Frost Counter previews the same return live deals (best of both stances)', () =>
{
    const { combat, enemy } = live();
    combat.registries = {
        ...combat.registries,
        proposalStatusRules: {
            weak: {
                behaviors: [{
                    kind: 'stanceCapacity',
                    additionalPerStack: 1,
                    maxStances: 2,
                    defensePriority: [
                        'counter',
                        'defend',
                        'evade',
                        'casting',
                        'attack',
                        'smash',
                        'sweep',
                    ],
                }],
            },
        },
    };
    combat.player.statuses.weak = { stacks: 1 };
    setProfileStance(combat, combat.player, {
        combatProfile: { maneuver: 'defend', camp: 'physical', range: 'melee' },
    });
    combat.piles.hand.push({ instanceId: 'mf1', cardId: 'frostCounter' });
    Object.assign(combat.player, { mana: 9, maxMana: 9 });
    const view = previewCard(combat, 'mf1', enemy.id);
    dispatch(combat, { type: 'playCard', cardInstanceId: 'mf1' });
    assert.equal(combat.player.concurrentStances?.length, 2, 'both stances retained');
    Object.assign(combat.player, { block: 5, persistentPoise: { value: 20, max: 20 } });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    const triggered = combat.eventLog.slice(start).find(e =>
        e.type === 'combatCounterTriggered' && e.cardId === 'frostCounter'
    );
    assert.ok(triggered, 'live returns');
    assert.equal(view.counterReturn.hp, triggered.amount, 'preview == live HP return');
    assert.equal(view.counterReturn.poise, triggered.poiseDamage, 'preview == live Poise return');
});

test('default Counter compact face keeps the actual computed HP reply and Block in two rows', () =>
{
    const { combat, enemy } = live();
    const view = previewCard(combat, 'cx1', enemy.id);
    assert.ok(
        view.counterReturn.poise > 0,
        'the real engine preview includes an automatic Poise reply',
    );
    const rows = cardFaceLines(view.resolvedDefinition, view, reg, null, { stanceEntry: false });
    const text = rows.map(row => row.html.replace(/<[^>]+>/g, ''));
    const grant = view.values.find(row => row.op === 'block');
    assert.equal(text[0], `Gain ${grant.value} Block`);
    assert.equal(text[1], `Counter ${view.counterReturn.hp}`);
    assert.equal(text.length, 2);
    assert.ok(
        !text.some(row => /Poise/.test(row)),
        'automatic Poise is kept in the Counter explanation',
    );
});
