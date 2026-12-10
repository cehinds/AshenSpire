// The rule template list: shipped templates parse, and the list is ordered by most recent use,
// then most uses, then label.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ParseRuleText,
    TriggerRuleVocab,
} from '../src/model/triggerRuleText.js';
import templateConfig from '../tools/score-studio/studio/triggerRuleTemplates.json' with { type: 'json' };
import {
    RankTemplates,
    ConfiguredTemplates,
    RuleTemplate,
    WithTemplate,
    WithUsage,
} from '../tools/score-studio/studio/triggerRuleTemplateModel.js';

const ATTRIBUTE = {
    id: 'might',
    label: 'Might',
    shortLabel: 'MGT',
};

test('every shipped template reads as a rule for an attribute', () =>
{
    const vocab = TriggerRuleVocab(ATTRIBUTE);
    ConfiguredTemplates(templateConfig.triggerRuleTemplates).forEach(template =>
    {
        assert.equal(ParseRuleText(template.text, vocab).ok, true, template.label);
    });
});

test('templates rank by last use, then uses, then label', () =>
{
    const items = [
        {
            id: 'a',
            label: 'Alpha',
        },
        {
            id: 'b',
            label: 'Beta',
        },
        {
            id: 'c',
            label: 'Gamma',
        },
        {
            id: 'd',
            label: 'Delta',
        },
    ];
    const usage = [
        ['b', 10],
        ['c', 20],
        ['b', 30],
        ['a', 5],
    ].reduce((all, [id, now]) => WithUsage(all, id, now), {});
    const order = RankTemplates(items, usage).map(item => item.id);
    assert.deepEqual(order, ['b', 'c', 'a', 'd']);
    assert.equal(RankTemplates(items, usage)[0].used, 2);
});

test('a saved template is a list item, and a repeat of its text replaces it', () =>
{
    const first = WithTemplate([], {
        label: 'One',
        text: 'x',
    }, 1);
    const second = WithTemplate(first, {
        label: 'Two',
        text: 'x',
    }, 2);
    assert.equal(second.length, 1);
    assert.equal(ConfiguredTemplates(second)[0].label, 'Two');
    assert.equal(RuleTemplate(ATTRIBUTE, {
        id: 'r',
        name: 'Rule',
    }, 'x').label, 'Might · Rule');
});
