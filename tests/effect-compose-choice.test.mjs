// A card choice asked inside a nested effect suspends the whole list, like one asked at the top.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import {
    FIRST,
    STEP,
    StartFight,
    PlayFirstCard,
    AnswerChoice,
} from './helpers/codex-fixture-fight.mjs';

// Plays the card, answers each choice in turn and checks the Block grows one step per answer.
function assertAsksInOrder(effects, asks, blocksAfterAll)
{
    const combat = StartFight({
        triggers: [],
        effects: structuredClone(effects),
    });
    PlayFirstCard(combat);
    for (let asked = FIRST; asked < asks; asked += STEP)
    {
        assert.ok(combat.pendingCardChoice);
        AnswerChoice(combat);
    }
    assert.equal(combat.pendingCardChoice, undefined);
    assert.equal(combat.player.block, fixture.choiceBlock * blocksAfterAll);
}

function blockBeforeFirstAnswer(effects)
{
    const combat = StartFight({
        triggers: [],
        effects: structuredClone(effects),
    });
    PlayFirstCard(combat);
    return combat.player.block ?? FIRST;
}

test('repeat around a chosen move waits for each answer before its dependents', () =>
{
    assert.equal(blockBeforeFirstAnswer(fixture.effects.repeatChoice), FIRST);
    assertAsksInOrder(fixture.effects.repeatChoice, fixture.repeatTimes, fixture.repeatTimes);
});

test('top-level effects ask in order (control)', () =>
{
    assert.equal(blockBeforeFirstAnswer(fixture.effects.topLevel), FIRST);
    assertAsksInOrder(fixture.effects.topLevel, fixture.repeatTimes, fixture.repeatTimes);
});

test('a repeat nested in an if/else keeps its rounds and the outer tail queued', () =>
{
    assertAsksInOrder(
        fixture.effects.nestedRepeat,
        fixture.repeatTimes,
        fixture.repeatTimes + STEP,
    );
});

test('a repeat inside a repeat asks every selection in order', () =>
{
    const asks = fixture.repeatTimes * fixture.repeatTimes;
    assertAsksInOrder(fixture.effects.doubleRepeat, asks, asks + fixture.repeatTimes);
});
