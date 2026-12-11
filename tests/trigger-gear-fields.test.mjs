// Every field the Studio trigger gear panel writes passes content validation, and the hand
// glow field is the one the combat rules name, not a literal in the validator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTriggers } from '../src/model/validate.js';
import { balanceCombatRules } from '../src/content/generated/balanceCombatRules.js';
import fixture from './fixtures/trigger-gear-fields.json' with { type: 'json' };

function problemsOf(trigger)
{
    const problems = [];
    const vctx = {
        err: (path, message) => problems.push(`${path}: ${message}`),
        registries: {},
    };
    validateTriggers([trigger], fixture.path, vctx);
    return problems;
}

test('a trigger with every gear panel field validates', () =>
{
    assert.deepEqual(problemsOf(fixture.trigger), []);
});

test('the glow flag the combat rules name is accepted on a trigger', () =>
{
    const flag = balanceCombatRules.handGlow.triggerFlag;
    assert.equal(fixture.trigger[flag], true);
    const { [flag]: removed, ...without } = fixture.trigger;
    assert.deepEqual(problemsOf(without), []);
    assert.deepEqual(problemsOf({ ...without, [flag]: true }), []);
});
