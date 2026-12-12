// A passive trigger's modifier keeps its own condition beside the trigger's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PassiveModifiersOf } from '../src/model/passiveTriggers.js';
import fixture from './fixtures/passive-modifier-conditions.json' with { type: 'json' };
import { PlayFixtureCard, StartFixtureFight } from './combatRulesHarness.mjs';

const FIRST = 0;

function hpLostByStrike(relicIds, block)
{
    const combat = StartFixtureFight(fixture, [], relicIds);
    combat.player.block = block;
    const [enemy] = combat.enemies;
    const before = enemy.hp;
    PlayFixtureCard(combat, fixture, fixture.strikeId, FIRST);
    return before - enemy.hp;
}

for (const row of fixture.guardedCases)
{
    test(row.name, () =>
    {
        const plain = hpLostByStrike([], row.block);
        assert.equal(hpLostByStrike(row.relics, row.block), plain + row.extra);
    });
}

test(fixture.titles.combined, () =>
{
    const [modifier] = PassiveModifiersOf([fixture.combinedTrigger.trigger]);
    assert.deepEqual(modifier.if, fixture.combinedTrigger.expected);
});
