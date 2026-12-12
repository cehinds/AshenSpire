// A card's play joins the chain log only once its choices are answered, and the log survives a
// combat snapshot round trip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatch } from '../src/engine/combat.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { createRng } from '../src/engine/rng.js';
import { PlayLogOf } from '../src/engine/playChain.js';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import { FIRST, StartFight, PlayFirstCard } from './helpers/codex-fixture-fight.mjs';

const ONE_PLAY = 1;

function chainEffects()
{
    return [
        structuredClone(fixture.choiceMove),
        {
            op: 'ifElse',
            when: {
                p: 'chain',
                family: fixture.chainFamily,
            },
            then: [
                {
                    op: 'block',
                    target: 'self',
                    amount: fixture.choiceBlock,
                },
            ],
            else: [],
        },
    ];
}

function answerChoice(combat)
{
    const [pendingId] = combat.pendingCardChoice.candidateIds;
    dispatch(combat, {
        type: fixture.choiceCommand,
        cardInstanceIds: [pendingId],
    });
}

test('a first play is not its own previous play after its choice is answered', () =>
{
    const combat = StartFight({
        triggers: [],
        effects: chainEffects(),
    });
    PlayFirstCard(combat);
    assert.equal(PlayLogOf(combat, combat.player).length, FIRST);
    answerChoice(combat);
    assert.equal(combat.player.block ?? FIRST, FIRST);
    assert.equal(PlayLogOf(combat, combat.player).length, ONE_PLAY);
});

test('a second play of the same group still chains (control)', () =>
{
    const combat = StartFight({
        triggers: [],
        effects: chainEffects(),
    });
    PlayFirstCard(combat);
    answerChoice(combat);
    PlayFirstCard(combat);
    answerChoice(combat);
    assert.equal(combat.player.block, fixture.choiceBlock);
});

test('the play log survives a combat snapshot round trip', () =>
{
    const combat = StartFight({
        triggers: [],
        effects: [],
    });
    PlayFirstCard(combat);
    assert.equal(PlayLogOf(combat, combat.player).length, ONE_PLAY);
    const restored = restoreCombatSnapshot({
        registries: combat.registries,
        rng: createRng(fixture.seed, combat.rng.getCounters()),
        snapshot: serializeCombatSnapshot(combat),
    });
    assert.deepEqual(PlayLogOf(restored, restored.player), PlayLogOf(combat, combat.player));
});
