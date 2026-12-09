// A rules-driven picker finds the Game rules section and entry that define its option.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ResolveRuleLink } from '../tools/score-studio/studio/ruleLinks.js';
import { RuleActionOptions } from '../tools/score-studio/studio/workspace/inspector/ruleLinkAction.js';

const fixture = JSON.parse(readFileSync(
    new URL('./fixtures/score-studio-rule-links.json', import.meta.url),
    'utf8',
));

for (const { name, picker, value, expected } of fixture.cases)
{
    test(`rule link: ${name}`, () =>
    {
        assert.deepEqual(ResolveRuleLink(picker, value), expected);
    });
}

test('the picker action says Edit this rule and exists only for a picker with a rule', () =>
{
    const withRule = RuleActionOptions('target', 'enemy');
    assert.equal(withRule.action.label, 'Edit this rule');
    assert.equal(typeof withRule.action.run, 'function');
    assert.deepEqual(RuleActionOptions('spCost', 1), {});
});
