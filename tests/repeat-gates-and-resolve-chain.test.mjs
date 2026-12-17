// A repeat keeps its own if and oncePerTurn gates whether it runs whole or opened for contact
// planning, and a cardResolved trigger reads the plays before the card, as cardPlayed does.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { createRng } from '../src/engine/rng.js';
import {
    FIRST,
    StartFight,
    PlayFirstCard,
    AnswerChoice,
} from './helpers/codex-fixture-fight.mjs';

function blockAfterPlays(effects, plays, combatOptions)
{
    const combat = StartFight({
        triggers: [],
        effects: structuredClone(effects),
    }, combatOptions);
    for (let played = FIRST; played < plays; played += fixture.playsStep)
    {
        PlayFirstCard(combat);
    }
    return combat.player.block ?? FIRST;
}

// The same plays with no effects set the baseline each mode adds on its own.
function gained(effects, plays, combatOptions)
{
    return blockAfterPlays(effects, plays, combatOptions)
        - blockAfterPlays([], plays, combatOptions);
}

test('a repeat guarded by an unmet if grants nothing, opened or not', () =>
{
    for (const options of [{}, fixture.expandedOptions])
    {
        assert.equal(gained(fixture.effects.gatedRepeat, fixture.playsStep, options), FIRST);
    }
});

test('a once-per-turn repeat runs its rounds on the first play only, opened or not', () =>
{
    const rounds = fixture.repeatTimes * fixture.choiceBlock;
    for (const options of [{}, fixture.expandedOptions])
    {
        assert.equal(gained(fixture.effects.onceRepeat, fixture.playsTwice, options), rounds);
    }
});

test('a cardResolved trigger sees a first play as no chain, then a chain on the second', () =>
{
    const run = plays =>
    {
        const combat = StartFight({
            triggers: [structuredClone(fixture.resolvedChainTrigger)],
        });
        for (let played = FIRST; played < plays; played += fixture.playsStep)
        {
            PlayFirstCard(combat);
        }
        return combat.player.block ?? FIRST;
    };
    assert.equal(run(fixture.playsStep), FIRST);
    assert.ok(run(fixture.playsTwice) > FIRST);
});

test('Block gained earlier in the card satisfies a repeat\'s hasBlock gate, opened or not', () =>
{
    const expected = fixture.choiceBlock * (fixture.repeatTimes + fixture.playsStep);
    for (const options of [{}, fixture.expandedOptions])
    {
        assert.equal(
            gained(fixture.effects.earlierBlockThenGated, fixture.playsStep, options),
            expected,
        );
    }
});

function gatedChoiceFight()
{
    const combat = StartFight({
        triggers: [],
        effects: structuredClone(fixture.effects.gatedChoiceRepeat),
    }, fixture.expandedOptions);
    PlayFirstCard(combat);
    return combat;
}

test('a snapshot taken between two rounds of a gated repeat resumes with the same result', () =>
{
    const control = gatedChoiceFight();
    while (control.pendingCardChoice)
    {
        AnswerChoice(control);
    }
    const combat = gatedChoiceFight();
    AnswerChoice(combat);
    const restored = restoreCombatSnapshot({
        registries: combat.registries,
        rng: createRng(fixture.seed, combat.rng.getCounters()),
        snapshot: serializeCombatSnapshot(combat),
    });
    while (restored.pendingCardChoice)
    {
        AnswerChoice(restored);
    }
    assert.equal(restored.player.block, control.player.block);
    assert.ok(control.player.block > FIRST);
});

test('a repeat reads its count from the Block gained earlier in the card, opened or not', () =>
{
    for (const options of [{}, fixture.expandedOptions])
    {
        const base = blockAfterPlays([], fixture.playsStep, options);
        const early = fixture.earlyBlock;
        const rounds = base + early;
        const expected = early + rounds * fixture.choiceBlock;
        assert.equal(
            gained(fixture.effects.blockThenTimesFromBlock, fixture.playsStep, options),
            expected,
        );
    }
});

test('a choose-one keeps its own if gate once its option is chosen', () =>
{
    for (const options of [{}, fixture.expandedOptions])
    {
        assert.equal(gained(fixture.effects.gatedChooseOne, fixture.playsStep, options), FIRST);
    }
});
