// Only a Power-tagged card installs its triggers on the player when played.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import { FIRST, StartFight, PlayFirstCard } from './helpers/codex-fixture-fight.mjs';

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
    assert.equal(combat.player.powers.length, 1);
});
