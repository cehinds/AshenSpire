// Composed groups run one after another in expanded combat, so a later group meets the Block an
// earlier one used: the preview row shows the Health the play takes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/composed-preview-charges.json' with { type: 'json' };
import {
    LAST,
    MODES,
    ShownRows,
    PlayedHealthLoss,
    Total,
} from './helpers/composed-preview-charges.mjs';

for (const name of fixture.blockCases)
{
    test([name, fixture.titles.block].join(fixture.titleSeparator), () =>
    {
        const options = MODES.at(LAST);
        for (const withCharge of [false, true])
        {
            const args = [
                fixture.effects[name],
                options,
                withCharge,
                fixture.scenarios[name],
            ];
            const shown = ShownRows(...args).map(row => row.value);
            assert.equal(Total(shown), PlayedHealthLoss(...args));
        }
    });
}
