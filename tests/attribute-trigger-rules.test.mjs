// The attribute trigger evaluator: v1 rules read as before, v2 rules take several WHENs, IFs,
// LIMITs, ODDs and DOs. Scenarios live in tests/fixtures/attribute-trigger-rules.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-trigger-rules.json' with { type: 'json' };
import { HasAttributeTriggersForEvent } from '../src/engine/attributeTriggers.js';
import { RunTriggerScenario } from './helpers/attribute-trigger-harness.mjs';

for (const scenario of fixture.scenarios)
{
    test(`${scenario.group}: ${scenario.name}`, () =>
    {
        const results = RunTriggerScenario(fixture, scenario);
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
