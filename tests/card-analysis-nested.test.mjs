// Card analysis (target plan, enemy-target and hit-badge gates) sees effects nested in composed ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardTargetPlan, assertCardTarget } from '../src/model/cardTargets.js';
import { cardNeedsEnemyTarget } from '../src/model/friendlyTargets.js';
import { cardAffectsEnemies, hitBadgeTargetIds } from '../src/model/hitBadge.js';
import fixture from './fixtures/card-analysis-nested.json' with { type: 'json' };

const PLAYERS = [
    {
        id: fixture.actorId,
        alive: true,
        connected: true,
    },
];
const ENEMIES = [
    {
        id: fixture.enemyId,
        alive: true,
    },
];

function planFor(card)
{
    return cardTargetPlan(card, fixture.actorId, ENEMIES, PLAYERS, { solo: true });
}

test('a card with enemy damage inside a repeat or if/else aims at enemies', () =>
{
    for (const card of [fixture.wrappedStrike, fixture.ifElseStrike])
    {
        const plan = planFor(card);
        assert.deepEqual(plan.legalIds, [fixture.enemyId]);
        assert.equal(assertCardTarget(plan, fixture.enemyId), fixture.enemyId);
    }
});

test('the plain card and a nested self-only card keep their plans (control)', () =>
{
    assert.deepEqual(planFor(fixture.plainStrike).legalIds, [fixture.enemyId]);
    assert.deepEqual(planFor(fixture.selfBlockOnly).legalIds, [fixture.actorId]);
});

test('the enemy-target and hit-badge gates see nested enemy damage', () =>
{
    assert.equal(cardNeedsEnemyTarget(fixture.wrappedStrike), true);
    assert.equal(cardAffectsEnemies(fixture.wrappedStrike), true);
    assert.deepEqual(hitBadgeTargetIds(fixture.wrappedStrike, ENEMIES), [fixture.enemyId]);
    assert.equal(cardAffectsEnemies(fixture.selfBlockOnly), false);
});
