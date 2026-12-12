// The charge a deferred top-level damage takes is in the contact plan, so the play deals the
// same amount, in every combat mode, whether or not an earlier composed effect ran.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/composed-preview-charges.json' with { type: 'json' };
import { MODES, PlayedDamage } from './helpers/composed-preview-charges.mjs';

for (const name of fixture.ownerCases)
{
    test(`${name}: the play gives the charge to exactly one damage`, () =>
    {
        for (const options of MODES)
        {
            const plain = PlayedDamage(fixture.effects[name], options, false);
            const charged = PlayedDamage(fixture.effects[name], options, true);
            assert.equal(charged.length, plain.length);
            assert.equal(charged.filter((amount, index) => amount > plain[index]).length, 1);
        }
    });
}
