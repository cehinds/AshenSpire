// A rules-driven picker finds the Game rules section and entry that define its option.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ResolveRuleLink } from '../tools/score-studio/studio/ruleLinks.js';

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
