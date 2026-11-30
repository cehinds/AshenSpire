import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEffects } from '../src/model/validate.js';
import { ReadTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE_NAME = 'funded-restore-validation.json';

const cases = ReadTestFixture(FIXTURE_NAME);

function collectErrors(effect)
{
    const errors = [];
    const context = {
        err: (path, message) =>
        {
            errors.push({
                path,
                message,
            });
        },
        nodeIds: new Set(),
        ids: { statuses: new Set() },
    };
    validateEffects([effect], cases.effectPath, context);
    return errors;
}

function restoreEffect(op, funded = cases.effect.funded)
{
    return {
        ...cases.effect,
        op,
        funded,
    };
}

test('a fixed-price grade may state the funded part of its own restore', () =>
{
    for (const op of cases.ops)
    {
        assert.deepEqual(collectErrors(restoreEffect(op)), [], op);
    }
});

test('a funded part must be a whole number no larger than its restore', () =>
{
    for (const op of cases.ops)
    {
        for (const funded of cases.badFundedParts)
        {
            const errors = collectErrors(restoreEffect(op, funded));
            const flagged = errors.some((row) => row.path.endsWith(cases.fundedField));
            assert.ok(flagged, `${op} funded ${funded}`);
        }
    }
});
