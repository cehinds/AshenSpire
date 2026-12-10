// A rule the Studio reads and writes back fires exactly as before. Cases live in
// tests/fixtures/studio-rule-roundtrip.json; the evaluator fixture supplies the owner and cards.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/studio-rule-roundtrip.json' with { type: 'json' };
import evaluatorFixture from './fixtures/attribute-trigger-rules.json' with { type: 'json' };
import { ReadClauses, WriteClauses } from '../tools/score-studio/studio/triggerRuleModel.js';
import { RunTriggerScenario } from './helpers/attribute-trigger-harness.mjs';

function effectsOf(rule, steps)
{
    return RunTriggerScenario(evaluatorFixture, {
        rule,
        steps,
    }).map(result => (
        {
            effects: result.effects,
            rollsUsed: result.rollsUsed,
        }
    ));
}

for (const found of fixture.rules)
{
    test(found.name, () =>
    {
        const written = WriteClauses(found.rule, ReadClauses(found.rule));
        const before = effectsOf(found.rule, found.steps);
        const after = effectsOf(written, found.steps);
        assert.deepEqual(after, before);
        found.steps.forEach((step, index) =>
        {
            assert.deepEqual(before[index].effects, step.effects);
        });
    });
}
