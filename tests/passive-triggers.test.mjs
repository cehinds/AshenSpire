// A relic's passive triggers change damage, attributes and pools while it is held. The fight
// prices no attribute into the pools here, so each case reads only its own modifiers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/passive-triggers.json' with { type: 'json' };
import { EffectiveEntityAttributes } from '../src/model/entityModifiers.js';
import { PlayFixtureCard, StartFixtureFight } from './combatRulesHarness.mjs';

const FIRST = 0;
const PINNED_RULES = { derivedStatRuleSnapshot: fixture.pinnedRules };

function startFight(relicIds)
{
    return StartFixtureFight(fixture, [], relicIds, PINNED_RULES);
}

function hpLostByStrike(relicIds)
{
    const combat = startFight(relicIds);
    const [enemy] = combat.enemies;
    const before = enemy.hp;
    PlayFixtureCard(combat, fixture, fixture.strikeId, FIRST);
    return before - enemy.hp;
}

function attributesWith(relicIds)
{
    const combat = startFight(relicIds);
    const base = combat.player.attributes || {};
    return {
        base,
        live: EffectiveEntityAttributes(combat, combat.player, base),
    };
}

for (const row of fixture.damageCases)
{
    test(row.name, () =>
    {
        const plain = hpLostByStrike([]);
        assert.equal(hpLostByStrike(row.relics), plain + row.extra);
    });
}

for (const row of fixture.attributeCases)
{
    test(row.name, () =>
    {
        const { base, live } = attributesWith(row.relics);
        for (const [attribute, change] of Object.entries(row.changes))
        {
            assert.equal((live[attribute] ?? FIRST) - (base[attribute] ?? FIRST), change);
        }
    });
}

test(fixture.titles.staminaPool, () =>
{
    const plain = startFight([]).player.maxStamina;
    const cursed = startFight(fixture.staminaCase.relics).player.maxStamina;
    assert.equal(cursed - plain, fixture.staminaCase.change);
});
