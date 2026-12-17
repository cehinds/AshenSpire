// The rule editor shows a raw effect's own fields, not the amount formula editor. Cases live in
// tests/fixtures/rule-bands-raw-action.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/rule-bands-raw-action.json' with { type: 'json' };
import { IsVocabAction } from '../tools/score-studio/studio/kit/ruleActionKind.js';

for (const found of fixture.cases)
{
    test(found.name, () =>
    {
        assert.equal(IsVocabAction(fixture.schema, found.action), found.vocab);
    });
}
