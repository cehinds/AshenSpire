// The base-card validator knows the stat keys a statOf formula may name.
import test from 'node:test';
import assert from 'node:assert/strict';
import spec from './fixtures/formula-stat-of.json' with { type: 'json' };
import { validateBaseCardEffects } from '../tools/base-cards.mjs';

function check(key)
{
    const definition = {
        id: spec.baseCard.id,
        effects: [],
        targetLimit: {
            f: spec.formulaOp,
            key,
            of: spec.selfRef,
        },
    };
    try
    {
        validateBaseCardEffects({
            rows: [{ definition }],
            statusSource: { statuses: [] },
        });
        return [];
    }
    catch (error)
    {
        return [error.message];
    }
}

test(spec.names.baseCards, () =>
{
    assert.deepEqual(check(spec.ratingId), []);
    assert.ok(check(spec.missingKey).length > 0);
});
