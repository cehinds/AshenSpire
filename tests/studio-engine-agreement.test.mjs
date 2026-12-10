// Whatever the Studio reads, writes or previews must agree with the engine. For every rule in the
// evaluator fixture: the rule read and written back fires the same, and the calculator's amount
// for its do entry equals the amount the engine enqueued.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-trigger-rules.json' with { type: 'json' };
import { ActionFormulaVocab } from '../src/model/actionFormula.js';
import shapeFixture from './fixtures/trigger-rule-shape.json' with { type: 'json' };
import { NormalizeTriggerRule } from '../src/model/triggerRuleTextForm.js';
import { RunTriggerScenario } from './helpers/attribute-trigger-harness.mjs';
import { ReadClauses, WriteClauses } from '../tools/score-studio/studio/triggerRuleModel.js';
import { PreviewAmount } from '../tools/score-studio/studio/triggerAmountPreview.js';

const ATTRIBUTES = [{ id: fixture.attributeId }];

function withDefaultDo(rule)
{
    return {
        do: fixture.defaultDo,
        ...rule,
    };
}

function previewContext(step)
{
    const attributes = {
        ...fixture.owner.attributes,
        ...step.attributes,
    };
    return {
        ownerValue: attributes[fixture.attributeId],
        level: step.ownerFields?.level ?? fixture.owner.level,
        attributes,
        values: { hp: fixture.owner.maxHp },
        vocab: ActionFormulaVocab(ATTRIBUTES),
    };
}

function amountOf(effect)
{
    return effect.amount ?? effect.stacks;
}

for (const scenario of fixture.scenarios)
{
    test('reads and writes back with the same fires and amounts: ' + scenario.name, () =>
    {
        const rule = withDefaultDo(scenario.rule);
        const written = WriteClauses(rule, ReadClauses(rule));
        const before = RunTriggerScenario(fixture, scenario, rule);
        const after = RunTriggerScenario(fixture, scenario, written);
        assert.deepEqual(after, before);
    });

    test('the calculator prices a single do like the engine: ' + scenario.name, () =>
    {
        const rule = withDefaultDo(scenario.rule);
        const actions = [rule.do].flat();
        if (actions.length !== 1)
        {
            return;
        }
        const results = RunTriggerScenario(fixture, scenario, rule);
        results.forEach((result, index) =>
        {
            const [effect] = result.queued;
            if (!effect || !Number.isFinite(amountOf(effect)))
            {
                return;
            }
            const step = scenario.steps[index];
            assert.equal(PreviewAmount(actions[0], previewContext(step)), amountOf(effect));
        });
    });
}

for (const valid of shapeFixture.valid)
{
    test('a valid shape reads and writes back to the same rule: ' + valid.name, () =>
    {
        const rule = withDefaultDo(valid.rule);
        const written = WriteClauses(rule, ReadClauses(rule));
        assert.deepEqual(NormalizeTriggerRule(written), NormalizeTriggerRule(rule));
    });
}
