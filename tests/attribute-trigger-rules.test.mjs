// The attribute trigger evaluator: v1 rules read as before, v2 rules take several WHENs, IFs,
// LIMITs, ODDs and DOs. Scenarios live in tests/fixtures/attribute-trigger-rules.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-trigger-rules.json' with { type: 'json' };
import { HasAttributeTriggersForEvent } from '../src/engine/attributeTriggers.js';
import { RunTriggerScenario } from './helpers/attribute-trigger-harness.mjs';

const { labels } = fixture;

function stepLabel(index, suffix)
{
    return [labels.step, index, suffix].join(fixture.emptyText);
}

for (const scenario of fixture.scenarios)
{
    test([scenario.group, scenario.name].join(labels.titleJoin), () =>
    {
        const results = RunTriggerScenario(fixture, scenario);
        results.forEach((result, index) =>
        {
            const step = scenario.steps[index];
            assert.deepEqual(result.effects, step.effects, stepLabel(index, labels.effects));
            if (step.queued !== undefined)
            {
                assert.deepEqual(result.queued, step.queued, stepLabel(index, labels.queued));
            }
            if (step.rollsUsed !== undefined)
            {
                assert.equal(result.rollsUsed, step.rollsUsed, stepLabel(index, labels.rolls));
            }
        });
    });
}

test(labels.whenProbe, () =>
{
    const registries = {
        attributes: [
            {
                id: fixture.attributeId,
                order: 1,
                triggeredRules: [fixture.whenProbe.rule],
            },
        ],
    };
    assert.equal(HasAttributeTriggersForEvent({ registries }, fixture.whenProbe.heard), true);
    assert.equal(HasAttributeTriggersForEvent({ registries }, fixture.whenProbe.unheard), false);
});
