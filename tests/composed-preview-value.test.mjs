// A composed effect's preview row reports what its children deal, with and without a charge.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/composed-preview-charges.json' with { type: 'json' };
import { MODES, ShownRows, PlayedDamage, Total } from './helpers/composed-preview-charges.mjs';

for (const name of fixture.composedCases)
{
    test(`the ${name} row shows what its children deal`, () =>
    {
        for (const options of MODES)
        {
            for (const withCharge of [false, true])
            {
                const [row] = ShownRows(fixture.effects[name], options, withCharge);
                const played = PlayedDamage(fixture.effects[name], options, withCharge);
                assert.equal(row.value, Total(played));
            }
        }
    });
}
