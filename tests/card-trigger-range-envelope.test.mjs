import test from 'node:test';
import assert from 'node:assert/strict';
import { live as cappedLive } from './helpers/fixcore-combat-rules.mjs';
import { uncappedCombat } from './helpers/uncapped-range.mjs';
import { dispatch } from '../src/engine/combat.js';
import { primeAccuracyRolls } from './accuracyFixture.mjs';
import { rangePairKey } from '../src/model/combatEngagement.js';

// A card trigger on the action that a once-only owned hook plans a range envelope for must be
// reserved by that envelope; before, it threw "outside the committed range envelope".
const FIXTURE_CARD_ID = 'fixture.range.watcher';
const CARD_BLOCK = 3;
const ATTACK_TYPE = 'attack';
const HAND_PILE = 'hand';
const DRAW_PILE = 'draw';
const EXTRA_CARD_ID = 'fixture.range.extra';
const COPIES = 8;
const DRAW_STRIKE_ID = 'fixture.range.drawStrike';
const ADD_STRIKE_ID = 'fixture.range.addStrike';
const HOOK = {
    on: 'damageDealt',
    once: true,
    if: {
        p: 'all',
        preds: [
            { p: 'eventIsAttack' },
            { p: 'eventSourceIsOwner' },
        ],
    },
    do: [
        {
            op: 'poiseDamage',
            amount: 4,
        },
    ],
};
const CARD_TRIGGER = {
    on: 'damageDealt',
    do: [
        {
            op: 'block',
            target: 'self',
            amount: CARD_BLOCK,
        },
    ],
};

function fight({ watcherPile = HAND_PILE, drawFirst = false, extras = null, addFirst = null } = {})
{
    const ctx = uncappedCombat(cappedLive());
    ctx.enemies = ctx.enemies.slice(0, 1);
    ctx.rangeState.engagements[rangePairKey('player:player', 'enemy:e1')] = 2;
    ctx.propertyMounts = {
        player: {
            fixture: {
                id: 'fixture',
                kind: 'property',
                rules: [{ triggers: [HOOK] }],
            },
        },
    };
    const watcher = {
        instanceId: 'range#watcher',
        cardId: FIXTURE_CARD_ID,
        upgraded: false,
    };
    const base = ctx.registries.cards.all().find(card => card.type === ATTACK_TYPE && card.effects?.length);
    const strikeId = base.id;
    ctx.strikeId = strikeId;
    const definition = {
        ...base,
        id: FIXTURE_CARD_ID,
        triggers: [CARD_TRIGGER],
    };
    const drawStrike = {
        ...base,
        id: DRAW_STRIKE_ID,
        effects: [
            {
                op: 'draw',
                amount: 1,
            },
            ...base.effects,
        ],
    };
    const fixtures = new Map([
        [FIXTURE_CARD_ID, definition],
        [DRAW_STRIKE_ID, drawStrike],
        [ADD_STRIKE_ID, {
            ...base,
            id: ADD_STRIKE_ID,
            effects: [
                {
                    op: 'addCard',
                    card: FIXTURE_CARD_ID,
                    pile: HAND_PILE,
                    count: 1,
                },
                ...base.effects,
            ],
        }],
        [EXTRA_CARD_ID, {
            ...base,
            id: EXTRA_CARD_ID,
            triggers: extras?.triggers ?? [],
        }],
    ]);
    const original = ctx.registries;
    ctx.registries = {
        ...original,
        cards: {
            ...original.cards,
            get: id => fixtures.get(id) ?? original.cards.get(id),
            has: id => fixtures.has(id) || original.cards.has(id),
        },
    };
    // Room in hand, so the draw has somewhere to put the card.
    ctx.piles.hand.length = 0;
    ctx.piles[watcherPile].unshift(watcher);
    const playedId = (addFirst && ADD_STRIKE_ID) || (drawFirst ? DRAW_STRIKE_ID : strikeId);
    ctx.piles.hand.push({
        instanceId: 'range#strike',
        cardId: playedId,
        upgraded: false,
    });
    for (let copy = 0; extras && copy < extras.count; copy += 1)
    {
        ctx.piles[extras.pile].push({
            instanceId: `range#extra${copy}`,
            cardId: EXTRA_CARD_ID,
            upgraded: false,
        });
    }
    ctx.strikeId = playedId;
    return ctx;
}

test('a card trigger fires on the action of a range-planned hook without refusal', () =>
{
    const ctx = fight();
    const strike = ctx.piles.hand.find(row => row.cardId === ctx.strikeId);
    ctx.player.stamina = 10;
    ctx.player.block = 0;
    primeAccuracyRolls(ctx, { count: 4 });
    assert.doesNotThrow(() => dispatch(ctx, {
        type: 'playCard',
        cardInstanceId: strike.instanceId,
        targetId: 'e1',
    }));
    assert.ok(ctx.player.block >= CARD_BLOCK, 'the card trigger granted its Block');
});

test('a card drawn during the action and then triggered is reserved by the envelope', () =>
{
    const ctx = fight({ watcherPile: DRAW_PILE, drawFirst: true });
    const strike = ctx.piles.hand.find(row => row.cardId === ctx.strikeId);
    ctx.player.stamina = 10;
    ctx.player.block = 0;
    primeAccuracyRolls(ctx, { count: 4 });
    assert.doesNotThrow(() => dispatch(ctx, {
        type: 'playCard',
        cardInstanceId: strike.instanceId,
        targetId: 'e1',
    }));
    assert.ok(ctx.player.block >= CARD_BLOCK, 'the drawn card trigger granted its Block');
});

const RANDOM_RIDER = {
    on: 'damageDealt',
    do: [
        {
            op: 'damage',
            target: 'randomEnemy',
            amount: 1,
        },
    ],
};
const HOSTILE_PREPARING = {
    on: 'cardPreparing',
    do: [
        {
            op: 'damage',
            target: 'enemy',
            amount: 1,
        },
    ],
};

function play(ctx)
{
    const strike = ctx.piles.hand.find(row => row.cardId === ctx.strikeId);
    ctx.player.stamina = 10;
    primeAccuracyRolls(ctx, { count: 4 });
    dispatch(ctx, {
        type: 'playCard',
        cardInstanceId: strike.instanceId,
        targetId: 'e1',
    });
    return ctx;
}

test('eight out-of-hand copies with a hostile rider do not refuse the attack', () =>
{
    const ctx = fight({
        extras: {
            pile: 'discard',
            count: COPIES,
            triggers: [RANDOM_RIDER],
        },
    });
    assert.doesNotThrow(() => play(ctx));
});

test('an exhausted card with a hostile preparing trigger does not block plays', () =>
{
    const ctx = fight({
        extras: {
            pile: 'exhaust',
            count: 1,
            triggers: [HOSTILE_PREPARING],
        },
    });
    assert.doesNotThrow(() => play(ctx));
});

test('out-of-hand trigger cards draw no random numbers', () =>
{
    const counters = extras => JSON.stringify(play(fight({ extras })).rng.getCounters());
    const withExtras = counters({
        pile: 'discard',
        count: COPIES,
        triggers: [RANDOM_RIDER],
    });
    assert.equal(withExtras, counters(null));
});

test('a card created in hand during the action fires without refusal', () =>
{
    const ctx = fight({ addFirst: true });
    ctx.piles.hand = ctx.piles.hand.filter(card => card.cardId === ctx.strikeId);
    ctx.player.block = 0;
    assert.doesNotThrow(() => play(ctx));
    assert.ok(ctx.player.block >= CARD_BLOCK, 'the created card trigger granted its Block');
});
