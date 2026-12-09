// What Apply checks in the code views of the Attributes tab, and the JSON text round trip.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-code-checks.json' with { type: 'json' };
import {
    CheckAttribute,
    CheckAttributeList,
    CheckCalculator,
    CheckFormulaRules,
    CheckGoverned,
    CheckTriggerRules,
} from '../tools/score-studio/studio/attributeCodeChecks.js';
import {
    JsonTextOf,
    ParseJsonText,
} from '../tools/score-studio/studio/kit/sectionCode.js';

const { context } = fixture;

function assertMessage(actual, expected)
{
    if (expected === null)
    {
        assert.equal(actual, null);
        return;
    }
    assert.ok(actual, expected);
    assert.ok(actual.includes(expected), actual);
}

for (const listCase of fixture.listCases)
{
    test(listCase.name, () =>
    {
        const actual = CheckAttributeList(listCase.value, {
            path: context.listPath,
            minCount: listCase.minCount,
        });
        assertMessage(actual, listCase.expected);
    });
}

for (const attributeCase of fixture.attributeCases)
{
    test(attributeCase.name, () =>
    {
        const actual = CheckAttribute(attributeCase.value, {
            path: context.editorPath,
            currentId: attributeCase.currentId,
        });
        assertMessage(actual, attributeCase.expected);
    });
}

for (const ruleCase of fixture.ruleCases)
{
    test(ruleCase.name, () =>
    {
        const actual = CheckFormulaRules(ruleCase.value, {
            path: context.rulesPath,
            attributeIds: context.attributeIds,
            roundingModes: context.roundingModes,
        });
        assertMessage(actual, ruleCase.expected);
    });
}

for (const triggerCase of fixture.triggerCases)
{
    test(triggerCase.name, () =>
    {
        const actual = CheckTriggerRules(triggerCase.value, {
            path: context.triggersPath,
            events: context.events,
            ops: context.ops,
        });
        assertMessage(actual, triggerCase.expected);
    });
}

for (const calculatorCase of fixture.calculatorCases)
{
    test(calculatorCase.name, () =>
    {
        const actual = CheckCalculator(calculatorCase.value, {
            path: context.calcPath,
            classIds: context.classIds,
            attributeIds: context.attributeIds,
        });
        assertMessage(actual, calculatorCase.expected);
    });
}

for (const governedCase of fixture.governedCases)
{
    test(governedCase.name, () =>
    {
        const actual = CheckGoverned(governedCase.value, {
            path: context.governsPath,
            statIds: context.statIds,
        });
        assertMessage(actual, governedCase.expected);
    });
}

for (const parseCase of fixture.parseCases)
{
    test(parseCase.name, () =>
    {
        const parsed = ParseJsonText(parseCase.text);
        assert.equal(parsed.ok, parseCase.ok);
        assert.equal(Boolean(parsed.message), !parseCase.ok);
    });
}

test('JSON text parses back to the same value', () =>
{
    const value = fixture.listCases[0].value;
    assert.deepEqual(ParseJsonText(JsonTextOf(value)).value, value);
});
