// A rules-driven picker finds the Game rules section and entry that define its option.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/score-studio-rule-links.json' with { type: 'json' };
import { ResolveRuleLink } from '../tools/score-studio/studio/ruleLinks.js';
import { RuleActionOptions } from '../tools/score-studio/studio/workspace/inspector/ruleLinkAction.js';

for (const { name, picker, value, expected } of fixture.cases)
{
    test(name, () =>
    {
        assert.deepEqual(ResolveRuleLink(picker, value), expected);
    });
}

for (const { name, picker, value, label } of fixture.actions)
{
    test(name, () =>
    {
        const options = RuleActionOptions(picker, value);
        assert.equal(options.action?.label, label);
        assert.equal(Boolean(options.action?.run), Boolean(label));
    });
}
