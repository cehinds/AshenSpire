// The triggered-rule shape: v1 and v2 rules pass, anything outside the vocabulary is refused
// with the path of the offending part. Cases live in tests/fixtures/trigger-rule-shape.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import shapeFixture from './fixtures/trigger-rule-shape.json' with { type: 'json' };
import scenarioFixture from './fixtures/attribute-trigger-rules.json' with { type: 'json' };
import { SCHEMAS } from '../src/model/schemas.js';
import { walkSchema } from '../src/model/validate/schemaWalk.js';

const RULE_PATH = 'rule';

function attributeErrors(triggeredRules)
{
    const errors = [];
    const attribute = {
        ...shapeFixture.attribute,
        triggeredRules,
    };
    walkSchema(attribute, SCHEMAS.attribute, 'attribute', {
        ids: {},
        err: (path, message) => errors.push({
            path,
            message,
        }),
    });
    return errors;
}

function ruleErrors(rule)
{
    return attributeErrors([rule]).map(error => (
        {
            ...error,
            path: error.path.replace('attribute.triggeredRules[0]', RULE_PATH),
        }
    ));
}

for (const validCase of shapeFixture.valid)
{
    test(`accepts ${validCase.name}`, () =>
    {
        assert.deepEqual(ruleErrors(validCase.rule), []);
    });
}

for (const invalidCase of shapeFixture.invalid)
{
    test(`refuses ${invalidCase.name}`, () =>
    {
        const errors = ruleErrors(invalidCase.rule);
        const found = errors.find(error => error.path === invalidCase.path);
        assert.ok(found, `no error at ${invalidCase.path}: ${JSON.stringify(errors)}`);
        assert.ok(
            found.message.includes(invalidCase.contains),
            `"${found.message}" lacks "${invalidCase.contains}"`,
        );
    });
}

test('every rule in the evaluator scenarios passes the shape check', () =>
{
    const rules = scenarioFixture.scenarios
        .filter(scenario => !scenario.refusedByShapeCheck)
        .map(scenario => scenario.rule);
    assert.deepEqual(attributeErrors(rules), []);
});
