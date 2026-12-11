import test from 'node:test';
import assert from 'node:assert/strict';
import { ProfileFight, HandRuleProfile } from './helpers/profile-hand-combat.mjs';
import { beginEnemyBurdens } from '../src/engine/enemyBurdens.js';

const ENEMY_POOL = 5;
const REFUSE_RESHUFFLE_ROWS = Object.freeze([
    {
        id: 'reshuffleWhenEmpty',
        active: false,
    },
]);

const burdenCardId = HandRuleProfile().content.cards.find(card => card.burden).id;

function enemyHoldingDiscardedBurden(rows)
{
    const combat = ProfileFight({ rows });
    const [enemy] = combat.enemies;
    enemy.burdenPiles = {
        draw: [],
        hand: [],
        discard: [{
            instanceId: 'burden-1',
            cardId: burdenCardId,
            upgraded: false,
        }],
        exhaust: [],
    };
    beginEnemyBurdens(combat, enemy, ENEMY_POOL);
    return enemy.burdenPiles;
}

test('an enemy draws its burden back from the discard pile when the draw pile is empty', () =>
{
    const piles = enemyHoldingDiscardedBurden([]);
    assert.equal(piles.hand.length, 1);
    assert.equal(piles.discard.length, 0);
});

test('an enemy draws nothing from an empty draw pile when reshuffle when empty is off', () =>
{
    const piles = enemyHoldingDiscardedBurden(REFUSE_RESHUFFLE_ROWS);
    assert.equal(piles.hand.length, 0);
    assert.equal(piles.discard.length, 1);
});
