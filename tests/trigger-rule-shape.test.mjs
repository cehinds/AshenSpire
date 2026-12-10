// The triggered-rule shape: v1 and v2 rules pass, anything outside the vocabulary is refused
// with the path of the offending part. Cases live in tests/fixtures/trigger-rule-shape.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import shapeFixture from './fixtures/trigger-rule-shape.json' with { type: 'json' };
import scenarioFixture from './fixtures/attribute-trigger-rules.json' with { type: 'json' };
import { SCHEMAS } from '../src/model/schemas.js';
import { walkSchema } from '../src/model/validate/schemaWalk.js';

const { labels } = shapeFixture;
const ids = Object.fromEntries(
    Object.entries(shapeFixture.ids).map(([registry, list]) => [registry, new Set(list)]),
);

function attributeErrors(triggeredRules)
{
    const errors = [];
    const attribute = {
        ...shapeFixture.attribute,
        triggeredRules,
    };
    walkSchema(attribute, SCHEMAS.attribute, labels.attributePath, {
        ids,
        nodeIds: new Set(shapeFixture.nodeIds),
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
            path: error.path.replace(labels.attributeRuleRoot, labels.rulePath),
        }
    ));
}

function titled(prefix, name)
{
    return prefix + name;
}

for (const validCase of shapeFixture.valid)
{
    test(titled(labels.accepts, validCase.name), () =>
    {
        assert.deepEqual(ruleErrors(validCase.rule), []);
    });
}

for (const invalidCase of shapeFixture.invalid)
{
    test(titled(labels.refuses, invalidCase.name), () =>
    {
        const errors = ruleErrors(invalidCase.rule);
        const found = errors.find(error => error.path === invalidCase.path);
        assert.ok(found, titled(labels.noError, invalidCase.path) + JSON.stringify(errors));
        const lacksFragment = found.message + labels.lacks + invalidCase.contains;
        assert.ok(found.message.includes(invalidCase.contains), lacksFragment);
    });
}

test(labels.scenarioRules, () =>
{
    const rules = scenarioFixture.scenarios
        .filter(scenario => !scenario.refusedByShapeCheck)
        .map(scenario => scenario.rule);
    assert.deepEqual(attributeErrors(rules), []);
});
