// The rule text line: when the sentence may be edited, and how an edit merges into the rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/rule-text-line.json' with { type: 'json' };
import { TriggerRuleVocab } from '../src/model/triggerRuleText.js';
import {
    IsTextEditable,
    MergeParsedRule,
} from '../tools/score-studio/studio/attributeRuleTextLine.js';

const vocab = TriggerRuleVocab(fixture.attribute);

test(fixture.titles.plain, () =>
{
    assert.equal(IsTextEditable(fixture.editable, vocab), true);
});

for (const readOnly of fixture.readOnlyCases)
{
    test([fixture.titles.readOnly, readOnly.name].join(fixture.titles.join), () =>
    {
        const rule = {
            ...fixture.editable,
            ...readOnly.patch,
        };
        assert.equal(IsTextEditable(rule, vocab), false);
    });
}

for (const harmless of fixture.harmlessCases)
{
    test([fixture.titles.harmless, harmless.name].join(fixture.titles.join), () =>
    {
        const rule = {
            ...fixture.editable,
            ...harmless.patch,
        };
        assert.equal(IsTextEditable(rule, vocab), true);
    });
}

test(fixture.titles.merge, () =>
{
    const merged = MergeParsedRule(fixture.merge.rule, fixture.merge.parsed);
    assert.deepEqual(merged, fixture.merge.expected);
});
