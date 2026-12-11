import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EffectiveEntityAttributes } from '../src/model/entityModifiers.js';
import { PlayFixtureCard, StartFixtureFight } from './combatRulesHarness.mjs';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/passive-triggers.json', import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const FIRST = 0;
const NO_PLAYER_OVERRIDES = {};

function hpLostByStrike(relicIds)
{
    const combat = StartFixtureFight(fixture, [], relicIds, NO_PLAYER_OVERRIDES);
    const [enemy] = combat.enemies;
    const before = enemy.hp;
    PlayFixtureCard(combat, fixture, fixture.strikeId, FIRST);
    return before - enemy.hp;
}

function attributesWith(relicIds)
{
    const combat = StartFixtureFight(fixture, [], relicIds);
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

test('a passive pool modifier changes max SP', () =>
{
    const plain = StartFixtureFight(fixture, [], []).player.maxStamina;
    const cursed = StartFixtureFight(fixture, [], fixture.staminaCase.relics).player.maxStamina;
    assert.equal(cursed - plain, fixture.staminaCase.change);
});
