// When an earlier composed effect is gated out, the later top-level damage takes the charge, and
// the preview shows exactly what the play then deals.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/composed-preview-charges.json' with { type: 'json' };
import {
    LAST,
    MODES,
    ShownRows,
    PlayedDamage,
} from './helpers/composed-preview-charges.mjs';

for (const name of fixture.ownerCases)
{
    test([name, fixture.titles.owner].join(fixture.titleSeparator), () =>
    {
        for (const options of MODES)
        {
            const rows = ShownRows(fixture.effects[name], options, true);
            const played = PlayedDamage(fixture.effects[name], options, true);
            assert.equal(rows.at(LAST).value, played.at(LAST));
        }
    });
}
