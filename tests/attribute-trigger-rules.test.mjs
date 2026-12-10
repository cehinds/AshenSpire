// The attribute trigger evaluator: v1 rules read as before, v2 rules take several WHENs, IFs,
// LIMITs, ODDs and DOs. Scenarios live in tests/fixtures/attribute-trigger-rules.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-trigger-rules.json' with { type: 'json' };
import {
    HasAttributeTriggersForEvent,
    ScanAttributeTriggers,
} from '../src/engine/attributeTriggers.js';

const DEFAULT_TURN = 1;

function buildOwner(step)
{
    const owner = structuredClone(fixture.owner);
    Object.assign(owner.attributes, step.attributes);
    if (step.hp !== undefined)
    {
        owner.hp = step.hp;
    }
    if (step.statuses)
    {
        owner.statuses = step.statuses;
    }
    return owner;
}

function buildRule(scenario)
{
    return {
        do: fixture.defaultDo,
        ...structuredClone(scenario.rule),
    };
}

function runScenario(scenario)
{
    const triggerState = new Map();
    const rule = buildRule(scenario);
    const registries = {
        attributes: [
            {
                id: fixture.attributeId,
                order: 1,
                triggeredRules: [rule],
            },
        ],
    };
    return scenario.steps.map(step =>
    {
        const queued = [];
        const rolls = [...(step.rolls ?? [])];
        const ctx = {
            registries,
            triggerState,
            turn: step.turn ?? DEFAULT_TURN,
            enemies: [],
            enqueue: entry => queued.push(entry),
            rng: {
                float: () => rolls.shift(),
            },
        };
        const card = step.card
            ? fixture.cards[step.card]
            : null;
        ScanAttributeTriggers(ctx, step.event, [buildOwner(step)], card);
        return {
            effects: queued.map(entry => entry.effect.op),
            rollsUsed: (step.rolls ?? []).length - rolls.length,
        };
    });
}

for (const scenario of fixture.scenarios)
{
    test(`${scenario.group}: ${scenario.name}`, () =>
    {
        const results = runScenario(scenario);
        results.forEach((result, index) =>
        {
            const step = scenario.steps[index];
            assert.deepEqual(result.effects, step.effects, `step ${index} effects`);
            if (step.rollsUsed !== undefined)
            {
                assert.equal(result.rollsUsed, step.rollsUsed, `step ${index} rolls`);
            }
        });
    });
}

test('HasAttributeTriggersForEvent reads an any-of when', () =>
{
    const registries = {
        attributes: [
            {
                id: fixture.attributeId,
                order: 1,
                triggeredRules: [{ when: { any: ['cardPlayed', 'turnStart'] } }],
            },
        ],
    };
    assert.equal(HasAttributeTriggersForEvent({ registries }, 'playerTurnStart'), true);
    assert.equal(HasAttributeTriggersForEvent({ registries }, 'enemyDied'), false);
});
