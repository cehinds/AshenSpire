// A pool modifier's formula amount is read like a number: at fight start, on a Power's install and expiry, and after a restore.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/pool-modifier-formula.json' with { type: 'json' };
import { StartFixtureFight } from './combatRulesHarness.mjs';
import codex from './fixtures/codex-findings.json' with { type: 'json' };
import { StartFight, PlayFirstCard } from './helpers/codex-fixture-fight.mjs';
import { ExpireTurnPowers } from '../src/engine/powers.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';

for (const row of fixture.poolCases)
{
    test(row.name, () =>
    {
        const plain = StartFixtureFight(fixture, [], []).player.maxStamina;
        const held = StartFixtureFight(fixture, [], row.relics).player.maxStamina;
        assert.equal(held - plain, row.change);
    });
}

function powerFight()
{
    return StartFight({
        tags: [codex.powerTag],
        powerDuration: codex.turnDuration,
        triggers: [structuredClone(fixture.powerTrigger)],
    });
}

test(fixture.titles.power, () =>
{
    const combat = powerFight();
    const before = combat.player.maxStamina;
    PlayFirstCard(combat);
    assert.equal(combat.player.maxStamina - before, fixture.powerChange);
    ExpireTurnPowers(combat, combat.player);
    assert.equal(combat.player.maxStamina, before);
});

test(fixture.titles.restore, () =>
{
    const combat = powerFight();
    const before = combat.player.maxStamina;
    PlayFirstCard(combat);
    const snapshot = JSON.parse(JSON.stringify(serializeCombatSnapshot(combat)));
    const restored = restoreCombatSnapshot({ snapshot, registries: combat.registries });
    assert.equal(restored.player.maxStamina - before, fixture.powerChange);
});
