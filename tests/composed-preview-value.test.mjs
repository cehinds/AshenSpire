// A composed effect's preview row reports what its children deal, with and without a charge.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/composed-preview-charges.json' with { type: 'json' };
import { MODES, ShownRows, PlayedDamage, Total } from './helpers/composed-preview-charges.mjs';

for (const name of fixture.composedCases)
{
    test([name, fixture.titles.value].join(fixture.titleSeparator), () =>
    {
        for (const options of MODES)
        {
            const charges = fixture.chargeFreeCases.includes(name) ? [false] : [false, true];
            for (const withCharge of charges)
            {
                const [row] = ShownRows(fixture.effects[name], options, withCharge);
                const played = PlayedDamage(fixture.effects[name], options, withCharge);
                assert.equal(row.value, Total(played));
            }
        }
    });
}
