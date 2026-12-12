// Each nested effect has its own once-per-turn key: siblings, a wrapper and its child, and a
// repeat's rounds each fire as they do at the top of a card.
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

const MODES = [{}, fixture.expandedOptions];

function fight(effects, options)
{
    return StartFight({
        triggers: [],
        effects: structuredClone(effects),
    }, options);
}

function blockOf(combat)
{
    return combat.player.block ?? FIRST;
}

function gained(effects, plays, options)
{
    const run = list =>
    {
        const combat = fight(list, options);
        for (let played = FIRST; played < plays; played += fixture.playsStep)
        {
            PlayFirstCard(combat);
        }
        return blockOf(combat);
    };
    return run(effects) - run([]);
}

const BOTH = fixture.onceBlocks.first + fixture.onceBlocks.second;

test('the top level already gives each once-per-turn effect its own key', () =>
{
    for (const options of MODES)
    {
        assert.equal(gained(fixture.effects.onceTopLevelPair, fixture.playsStep, options), BOTH);
    }
});

test('two once-per-turn children of a repeat each fire', () =>
{
    for (const options of MODES)
    {
        assert.equal(gained(fixture.effects.onceTwoChildren, fixture.playsStep, options), BOTH);
    }
});

test('they fire once per turn, not once per later play', () =>
{
    for (const options of MODES)
    {
        assert.equal(gained(fixture.effects.onceTwoChildren, fixture.playsTwice, options), BOTH);
    }
});

test('one once-per-turn child fires once across all of a repeat\'s rounds', () =>
{
    for (const options of MODES)
    {
        assert.equal(
            gained(fixture.effects.onceOneChildThreeRounds, fixture.playsStep, options),
            fixture.choiceBlock,
        );
    }
});

test('a once-per-turn wrapper and its once-per-turn child each fire', () =>
{
    for (const options of MODES)
    {
        assert.equal(
            gained(fixture.effects.onceWrapperAndChild, fixture.playsStep, options),
            fixture.choiceBlock,
        );
    }
});

test('the key survives a snapshot taken at a choice inside the repeat', () =>
{
    for (const options of MODES)
    {
        const combat = fight(fixture.effects.onceChoiceThenChild, options);
        PlayFirstCard(combat);
        const restored = restoreCombatSnapshot({
            registries: combat.registries,
            rng: createRng(fixture.seed, combat.rng.getCounters()),
            snapshot: serializeCombatSnapshot(combat),
        });
        AnswerChoice(restored);
        PlayFirstCard(restored);
        AnswerChoice(restored);
        const plain = fight(fixture.effects.onceChoiceThenChild.map(effect => (
            { ...effect, do: effect.do.filter(step => step.op !== 'block') }
        )), options);
        for (let played = FIRST; played < fixture.playsTwice; played += fixture.playsStep)
        {
            PlayFirstCard(plain);
            AnswerChoice(plain);
        }
        assert.equal(blockOf(restored) - blockOf(plain), fixture.choiceBlock);
    }
});
