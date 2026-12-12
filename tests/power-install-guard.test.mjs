// Only a Power-tagged card installs its triggers on the player when played; its pool modifiers
// follow the Power's lifetime.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import { FIRST, STEP, StartFight, PlayFirstCard } from './helpers/codex-fixture-fight.mjs';
import { ExpireTurnPowers } from '../src/engine/powers.js';

test('an ordinary card with triggers installs no Power when played', () =>
{
    const combat = StartFight({});
    PlayFirstCard(combat);
    assert.equal((combat.player.powers ?? []).length, FIRST);
});

test('a Power-tagged card with triggers installs exactly one Power', () =>
{
    const combat = StartFight({ tags: [fixture.powerTag] });
    PlayFirstCard(combat);
    assert.equal(combat.player.powers.length, STEP);
});

test('a Power with a pool modifier raises the maximum when played', () =>
{
    const combat = StartFight({
        tags: [fixture.powerTag],
        triggers: [structuredClone(fixture.passivePoolTrigger)],
    });
    const before = combat.player.maxHp;
    PlayFirstCard(combat);
    assert.equal(combat.player.maxHp, before + fixture.poolBonus);
});

test('a turn-long Power gives its pool bonus back when it expires', () =>
{
    const combat = StartFight({
        tags: [fixture.powerTag],
        powerDuration: fixture.turnDuration,
        triggers: [structuredClone(fixture.passivePoolTrigger)],
    });
    const before = combat.player.maxHp;
    PlayFirstCard(combat);
    ExpireTurnPowers(combat, combat.player);
    assert.equal(combat.player.maxHp, before);
});
