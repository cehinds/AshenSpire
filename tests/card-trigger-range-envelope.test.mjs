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

function fight()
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
    const original = ctx.registries;
    ctx.registries = {
        ...original,
        cards: {
            ...original.cards,
            get: id => (id === FIXTURE_CARD_ID ? definition : original.cards.get(id)),
            has: id => id === FIXTURE_CARD_ID || original.cards.has(id),
        },
    };
    ctx.piles.hand.push(watcher, {
        instanceId: 'range#strike',
        cardId: strikeId,
        upgraded: false,
    });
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
