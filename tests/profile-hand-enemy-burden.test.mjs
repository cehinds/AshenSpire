import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/profile-hand-rules/burden.json' with { type: 'json' };
import { ProfileFight, HandRuleProfile } from './helpers/profile-hand-combat.mjs';
import { beginEnemyBurdens } from '../src/engine/enemyBurdens.js';

const burdenCardId = HandRuleProfile().content.cards.find(card => card.burden).id;

function enemyHoldingDiscardedBurden(rows)
{
    const combat = ProfileFight({ rows });
    const [enemy] = combat.enemies;
    enemy.burdenPiles = {
        draw: [],
        hand: [],
        discard: [{
            instanceId: fixture.burdenInstanceId,
            cardId: burdenCardId,
            upgraded: false,
        }],
        exhaust: [],
    };
    beginEnemyBurdens(combat, enemy, fixture.pool);
    return enemy.burdenPiles;
}

test(fixture.names.reshuffles, () =>
{
    const piles = enemyHoldingDiscardedBurden({});
    assert.equal(piles.hand.length, 1);
    assert.equal(piles.discard.length, 0);
});

test(fixture.names.refuses, () =>
{
    const piles = enemyHoldingDiscardedBurden(fixture.refuseRows);
    assert.equal(piles.hand.length, 0);
    assert.equal(piles.discard.length, 1);
});
