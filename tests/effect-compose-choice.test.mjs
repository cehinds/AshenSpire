// A card choice asked inside a nested effect suspends the whole list, like one asked at the top.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatch } from '../src/engine/combat.js';
import fixture from './fixtures/codex-findings.json' with { type: 'json' };
import { FIRST, StartFight, PlayFirstCard } from './helpers/codex-fixture-fight.mjs';

const STEP = 1;

function choiceEffect()
{
    return structuredClone(fixture.choiceMove);
}

function blockEffect()
{
    return {
        op: 'block',
        target: 'self',
        amount: fixture.choiceBlock,
    };
}

function answerChoice(combat)
{
    const [pendingId] = combat.pendingCardChoice.candidateIds;
    dispatch(combat, {
        type: fixture.choiceCommand,
        cardInstanceIds: [pendingId],
    });
}

function assertAsksInOrder(effects, blockAfterEach)
{
    const combat = StartFight({ triggers: [], effects });
    PlayFirstCard(combat);
    for (let asked = STEP; asked <= fixture.repeatTimes; asked += STEP)
    {
        assert.ok(combat.pendingCardChoice, `selection ${asked} is pending`);
        assert.equal(combat.player.block, blockAfterEach * (asked - STEP));
        answerChoice(combat);
    }
    assert.equal(combat.pendingCardChoice, undefined);
    assert.equal(combat.player.block, blockAfterEach * fixture.repeatTimes);
}

test('repeat around a chosen move asks once per round and runs dependents after each answer', () =>
{
    assertAsksInOrder([
        {
            op: 'repeat',
            times: fixture.repeatTimes,
            do: [choiceEffect(), blockEffect()],
        },
    ], fixture.choiceBlock);
});

test('top-level effects ask in order (control)', () =>
{
    assertAsksInOrder([
        choiceEffect(),
        blockEffect(),
        choiceEffect(),
        blockEffect(),
    ], fixture.choiceBlock);
});

test('a repeat nested in an if/else keeps its remaining rounds and the outer tail queued', () =>
{
    const combat = StartFight({
        triggers: [],
        effects: [
            {
                op: 'ifElse',
                when: {
                    p: 'hasBlock',
                    of: 'owner',
                },
                then: [],
                else: [
                    {
                        op: 'repeat',
                        times: fixture.repeatTimes,
                        do: [choiceEffect(), blockEffect()],
                    },
                    blockEffect(),
                ],
            },
        ],
    });
    PlayFirstCard(combat);
    answerChoice(combat);
    assert.ok(combat.pendingCardChoice, 'the second round asks next');
    assert.equal(combat.player.block, fixture.choiceBlock);
    answerChoice(combat);
    assert.equal(combat.player.block, fixture.choiceBlock * (fixture.repeatTimes + STEP));
});

test('a repeat inside a repeat asks every selection in order, once per round pair', () =>
{
    const combat = StartFight({
        triggers: [],
        effects: [
            {
                op: 'repeat',
                times: fixture.repeatTimes,
                do: [
                    {
                        op: 'repeat',
                        times: fixture.repeatTimes,
                        do: [choiceEffect(), blockEffect()],
                    },
                    blockEffect(),
                ],
            },
        ],
    });
    PlayFirstCard(combat);
    const asks = fixture.repeatTimes * fixture.repeatTimes;
    for (let asked = FIRST; asked < asks; asked += STEP)
    {
        assert.ok(combat.pendingCardChoice, `selection ${asked + STEP} is pending`);
        answerChoice(combat);
    }
    assert.equal(combat.pendingCardChoice, undefined);
    const blocks = asks + fixture.repeatTimes;
    assert.equal(combat.player.block, fixture.choiceBlock * blocks);
});
