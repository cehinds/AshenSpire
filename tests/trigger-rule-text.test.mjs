// The trigger rule text form: a rule written as one sentence with {keywords}.
// Cases live in tests/fixtures/trigger-rule-text.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-rule-text.json' with { type: 'json' };
import { TriggerRuleVocab } from '../src/model/triggerRuleVocab.js';
import { FormatRuleText } from '../src/model/triggerRuleTextFormat.js';
import { NormalizeTriggerRule } from '../src/model/triggerRuleTextForm.js';

const vocab = TriggerRuleVocab(fixture.attribute);

for (const formatCase of fixture.formatCases)
{
    test(`writes ${formatCase.name}`, () =>
    {
        assert.equal(FormatRuleText(formatCase.rule, vocab), formatCase.text);
    });
}

test('writing a rule leaves the rule as it was', () =>
{
    for (const formatCase of fixture.formatCases)
    {
        const before = structuredClone(formatCase.rule);
        FormatRuleText(formatCase.rule, vocab);
        assert.deepEqual(formatCase.rule, before);
    }
});

test('the canonical form folds the older spellings into the newer', () =>
{
    const older = fixture.formatCases[1].rule;
    assert.deepEqual(NormalizeTriggerRule(older), {
        when: 'cardPlayed',
        if: { cardType: 'spell' },
        do: [
            {
                op: 'block',
                target: 'self',
                scaleByAttribute: true,
                scale: 1,
                flat: 0,
            },
        ],
    });
});
