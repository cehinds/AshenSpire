// The rule template list: shipped templates parse, and the list is ordered by most recent use,
// then most uses, then label.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-studio/templates.json' with { type: 'json' };
import {
    ParseRuleText,
    TriggerRuleVocab,
} from '../src/model/triggerRuleText.js';
import templateConfig from '../tools/score-studio/studio/triggerRuleTemplates.json' with { type: 'json' };
import {
    ConfiguredTemplates,
    RankTemplates,
    RuleTemplate,
    WithTemplate,
    WithUsage,
} from '../tools/score-studio/studio/triggerRuleTemplateModel.js';

test(fixture.titles.shipped, () =>
{
    const vocab = TriggerRuleVocab(fixture.attribute);
    ConfiguredTemplates(templateConfig.triggerRuleTemplates).forEach(template =>
    {
        assert.equal(ParseRuleText(template.text, vocab).ok, true, template.label);
    });
});

test(fixture.titles.rank, () =>
{
    const usage = fixture.rank.uses.reduce((all, use) => WithUsage(all, use.id, use.at), {});
    const ranked = RankTemplates(fixture.rank.items, usage);
    assert.deepEqual(ranked.map(item => item.id), fixture.rank.order);
    assert.equal(ranked[0].used, fixture.rank.firstUsed);
});

test(fixture.titles.saved, () =>
{
    const { first, second, rule, ruleLabel } = fixture.saved;
    const once = WithTemplate([], first, first.at);
    const twice = WithTemplate(once, second, second.at);
    assert.equal(twice.length, once.length);
    assert.equal(ConfiguredTemplates(twice)[0].label, second.label);
    assert.equal(RuleTemplate(fixture.attribute, rule, first.text).label, ruleLabel);
});
