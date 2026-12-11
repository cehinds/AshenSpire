// Modifiers in mixed combine modes on one card resolve in one place, by priority then by the
// configured order of the modes, and the card's damage in a headless fight is the resolved value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evalPredicate } from '../src/engine/triggers.js';
import { ResolveEntityModifiers } from '../src/model/entityModifiers.js';
import { PlayFixtureCard, StartFixtureFight } from './combatRulesHarness.mjs';
import fixture from './fixtures/effect-stacking.json' with { type: 'json' };

const FIRST = 0;
const NO_HAND = [];

function breakdownOf(combat)
{
    const card = combat.registries.cards.get(fixture.strikeId);
    const check = (condition) => evalPredicate(combat, condition, {
        owner: combat.player,
        card,
    });
    return ResolveEntityModifiers(combat, combat.player, fixture.target, fixture.baseDamage, check);
}

function damageDealt(relicIds)
{
    const combat = StartFixtureFight(fixture, NO_HAND, relicIds);
    const before = combat.enemies[FIRST].hp;
    PlayFixtureCard(combat, fixture, fixture.strikeId, FIRST);
    return before - combat.enemies[FIRST].hp;
}

for (const row of fixture.cases)
{
    test(row.name, () =>
    {
        const combat = StartFixtureFight(fixture, NO_HAND, row.relics);
        const breakdown = breakdownOf(combat);
        assert.equal(breakdown.base, fixture.baseDamage);
        assert.equal(breakdown.value, row.value);
        assert.deepEqual(
            breakdown.steps.map(step => (
                {
                    mode: step.mode,
                    amount: step.amount,
                    source: step.source.id,
                }
            )),
            row.steps,
        );
    });

    test(row.hitName, () =>
    {
        const plain = damageDealt([]);
        assert.equal(damageDealt(row.relics) - plain, row.value - fixture.baseDamage);
    });
}

test(fixture.emptyName, () =>
{
    const combat = StartFixtureFight(fixture, NO_HAND, []);
    assert.deepEqual(breakdownOf(combat).steps, []);
});
