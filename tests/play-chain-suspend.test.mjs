// A card's play joins the chain log only once its choices are answered, and the log survives a
// combat snapshot round trip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { createRng } from '../src/engine/rng.js';
import { PlayLogOf } from '../src/engine/playChain.js';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import {
    FIRST,
    STEP,
    StartFight,
    PlayFirstCard,
    AnswerChoice,
} from './helpers/codex-fixture-fight.mjs';

function chainFight()
{
    return StartFight({
        triggers: [],
        effects: structuredClone(fixture.effects.chain),
    });
}

test('a first play is not its own previous play after its choice is answered', () =>
{
    const combat = chainFight();
    PlayFirstCard(combat);
    assert.equal(PlayLogOf(combat, combat.player).length, FIRST);
    AnswerChoice(combat);
    assert.equal(combat.player.block ?? FIRST, FIRST);
    assert.equal(PlayLogOf(combat, combat.player).length, STEP);
});

test('a second play of the same group still chains (control)', () =>
{
    const combat = chainFight();
    PlayFirstCard(combat);
    AnswerChoice(combat);
    PlayFirstCard(combat);
    AnswerChoice(combat);
    assert.equal(combat.player.block, fixture.choiceBlock);
});

test('the play log survives a combat snapshot round trip', () =>
{
    const combat = StartFight({ triggers: [] });
    PlayFirstCard(combat);
    assert.equal(PlayLogOf(combat, combat.player).length, STEP);
    const restored = restoreCombatSnapshot({
        registries: combat.registries,
        rng: createRng(fixture.seed, combat.rng.getCounters()),
        snapshot: serializeCombatSnapshot(combat),
    });
    assert.deepEqual(PlayLogOf(restored, restored.player), PlayLogOf(combat, combat.player));
});
