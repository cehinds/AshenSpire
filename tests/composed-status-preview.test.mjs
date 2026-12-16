import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/composed-preview-charges.json' with { type: 'json' };
import {
    MODES,
    ShownRows,
    PlayedDamage,
} from './helpers/composed-preview-charges.mjs';

function damages(rows)
{
    return rows.filter(row => !row.skipped).flatMap(row => row.children
        ? damages(row.children)
        : [row].filter(child => child.op === fixture.passThroughOp).map(child => child.value));
}

for (const name of fixture.statusCases)
{
    test([name, fixture.titles.sync].join(fixture.titleSeparator), () =>
    {
        for (const options of MODES)
        {
            for (const withCharge of [false, true])
            {
                const args = [
                    fixture.effects[name],
                    options,
                    withCharge,
                ];
                assert.deepEqual(damages(ShownRows(...args)), PlayedDamage(...args));
            }
        }
    });
}
