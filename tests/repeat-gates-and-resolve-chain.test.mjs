// A repeat keeps its own if and oncePerTurn gates whether it runs whole or opened for contact
// planning, and a cardResolved trigger reads the plays before the card, as cardPlayed does.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import { FIRST, StartFight, PlayFirstCard } from './helpers/codex-fixture-fight.mjs';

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
