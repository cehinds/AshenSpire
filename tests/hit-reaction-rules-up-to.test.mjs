import assert from 'node:assert/strict';
import { test } from 'node:test';
import cases from './fixtures/hit-reaction-rules-up-to.json' with { type: 'json' };

globalThis.location = { hostname: cases.host };
globalThis.localStorage = {
    getItem: () => null,
    setItem: () =>
    {},
};
const { RulesUpTo } = await import('../tools/score-studio/studio/hitReactionActions.js');

const idsOf = (rules) => rules.map((rule) => rule[cases.idKey]);

test(cases.title, () =>
{
    const picked = RulesUpTo(cases.rules, cases.rules[cases.selected]);
    assert.deepEqual(idsOf(picked), cases.expected);
});

test(cases.missingTitle, () =>
{
    assert.deepEqual(RulesUpTo(cases.rules, cases.missingRule), cases.rules);
});
