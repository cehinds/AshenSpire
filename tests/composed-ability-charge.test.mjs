// A pending ability charge goes to the first eligible effect of the card in card order, whether
// that effect is at the top or inside a composed block, and is spent once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import { grantAbilityCharge } from '../src/engine/abilityRiders.js';
import { previewCard } from '../src/engine/combat.js';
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

// The Block amounts in the order they land, with and without the pending charge.
function blockAmounts(effects, options, withCharge)
{
    const combat = withCharge
        ? chargedFight(effects, options)
        : StartFight({
            triggers: [],
            effects: structuredClone(effects),
        }, options);
    PlayFirstCard(combat);
    return combat.eventLog
        .filter(event => event.type === fixture.blockEvent)
        .map(event => event.amount);
}

function chargeLandedAt(effects, options)
{
    const plain = blockAmounts(effects, options, false);
    const charged = blockAmounts(effects, options, true);
    assert.equal(charged.length, plain.length);
    return {
        plain,
        extras: charged.map((amount, index) => amount - plain[index]),
    };
}

test('a repeat before a top-level block gives its child the charge, not the later block', () =>
{
    for (const options of MODES)
    {
        const { plain, extras } = chargeLandedAt(fixture.effects.repeatThenTopBlock, options);
        const topIndex = plain.indexOf(fixture.chargeOrder.topAmount);
        assert.equal(extras[topIndex], FIRST);
        assert.equal(extras.filter(extra => extra > FIRST).length, fixture.playsStep);
        assert.equal(extras.find(extra => extra > FIRST), fixture.pendingCharge.block);
    }
});

test('when the earlier repeat is gated out, the later top-level block takes the charge', () =>
{
    for (const options of MODES)
    {
        const { plain, extras } = chargeLandedAt(fixture.effects.gatedRepeatThenTopBlock, options);
        const topIndex = plain.indexOf(fixture.chargeOrder.topAmount);
        assert.equal(extras[topIndex], fixture.pendingCharge.block);
        assert.equal(extras.filter(extra => extra > FIRST).length, fixture.playsStep);
    }
});

test('the preview of a block after a repeat matches what the play then grants', () =>
{
    for (const options of MODES)
    {
        const combat = chargedFight(fixture.effects.repeatThenTopBlock, options);
        const shown = previewCard(combat, combat.piles.hand[FIRST].instanceId).values
            .find(entry => entry.op === fixture.blockOp);
        const played = blockAmounts(fixture.effects.repeatThenTopBlock, options, true);
        const plain = blockAmounts(fixture.effects.repeatThenTopBlock, options, false);
        assert.equal(shown.value, played[plain.indexOf(fixture.chargeOrder.topAmount)]);
    }
});

test('a block that reads the owner\'s Block sees the charged block of the repeat before it', () =>
{
    const both = (fixture.choiceBlock + fixture.pendingCharge.block) * fixture.playsTwice;
    for (const options of MODES)
    {
        const wrapped = gainedBy(fixture.effects.repeatThenMirrorBlock, options);
        const plain = gainedBy(fixture.effects.plainThenMirrorBlock, options);
        assert.equal(wrapped.gained, plain.gained);
        assert.ok(wrapped.gained >= both);
    }
    assert.equal(gainedBy(fixture.effects.repeatThenMirrorBlock, MODES[FIRST]).gained, both);
});
