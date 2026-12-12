// A pending ability charge goes to the first eligible effect of the card in card order, whether
// that effect is at the top or inside a composed block, and is spent once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import { grantAbilityCharge } from '../src/engine/abilityRiders.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { createRng } from '../src/engine/rng.js';
import {
    FIRST,
    StartFight,
    PlayFirstCard,
    AnswerChoice,
} from './helpers/codex-fixture-fight.mjs';

function chargedFight(effects, options)
{
    const combat = StartFight({
        triggers: [],
        effects: structuredClone(effects),
    }, options);
    grantAbilityCharge(combat.player, structuredClone(fixture.pendingCharge));
    return combat;
}

function charge(combat)
{
    return Object.keys(combat.player.abilityRiders.charges).length;
}

function blockOf(combat)
{
    return combat.player.block ?? FIRST;
}

function gainedBy(effects, options)
{
    const combat = chargedFight(effects, options);
    PlayFirstCard(combat);
    const plain = chargedFight([], options);
    PlayFirstCard(plain);
    return {
        gained: blockOf(combat) - blockOf(plain),
        left: charge(combat),
    };
}

const MODES = [{}, fixture.expandedOptions];

test('a top-level block takes the charge', () =>
{
    for (const options of MODES)
    {
        const result = gainedBy(fixture.effects.topBlock, options);
        assert.equal(result.gained, fixture.choiceBlock + fixture.pendingCharge.block);
        assert.equal(result.left, FIRST);
    }
});

test('the same block inside a repeat takes the charge too', () =>
{
    for (const options of MODES)
    {
        const result = gainedBy(fixture.effects.repeatBlock, options);
        assert.equal(result.gained, fixture.choiceBlock + fixture.pendingCharge.block);
        assert.equal(result.left, FIRST);
    }
});

test('across a repeat\'s rounds only the first eligible block gets the charge', () =>
{
    const rounds = fixture.choiceBlock * fixture.repeatTimes;
    for (const options of MODES)
    {
        const result = gainedBy(fixture.effects.twoRoundRepeatBlock, options);
        assert.equal(result.gained, rounds + fixture.pendingCharge.block);
    }
});

test('a gated-out block gains nothing and the charge is spent as at the top level', () =>
{
    for (const options of MODES)
    {
        const result = gainedBy(fixture.effects.gatedFailRepeatBlock, options);
        assert.equal(result.gained, FIRST);
        assert.equal(result.left, FIRST);
    }
});

test('the allocation survives a snapshot taken at a card choice inside the repeat', () =>
{
    for (const options of MODES)
    {
        const combat = chargedFight(fixture.effects.choiceThenRepeatBlock, options);
        PlayFirstCard(combat);
        assert.ok(combat.pendingCardChoice);
        const restored = restoreCombatSnapshot({
            registries: combat.registries,
            rng: createRng(fixture.seed, combat.rng.getCounters()),
            snapshot: serializeCombatSnapshot(combat),
        });
        AnswerChoice(restored);
        const plain = chargedFight(fixture.effects.choiceThenRepeatBlock.map(effect => (
            { ...effect, do: effect.do.filter(step => step.op !== 'block') }
        )), options);
        PlayFirstCard(plain);
        AnswerChoice(plain);
        assert.equal(
            blockOf(restored) - blockOf(plain),
            fixture.choiceBlock + fixture.pendingCharge.block,
        );
    }
});
