// A charge is taken once across a card's top-level, nested and deferred damage, and the preview
// lists the same amounts the play deals, in ordinary and expanded combat.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/composed-preview-charges.json' with { type: 'json' };
import { FIRST } from './helpers/codex-fixture-fight.mjs';
import { MODES, ShownRows, PlayedDamage } from './helpers/composed-preview-charges.mjs';

const ONE = 1;

function leafRows(rows)
{
    return rows
        .filter(row => !row.skipped)
        .flatMap(row => (row.children ? leafRows(row.children) : [row]));
}

function shownDamages(rows)
{
    return leafRows(rows)
        .filter(row => row.op === fixture.passThroughOp && !row.skipped)
        .map(row => row.value);
}

for (const name of fixture.syncCases)
{
    test([name, fixture.titles.sync].join(fixture.titleSeparator), () =>
    {
        const modes = fixture.ordinaryOnlyCases.includes(name) ? MODES.slice(FIRST, ONE) : MODES;
        for (const options of modes)
        {
            const rows = ShownRows(fixture.effects[name], options, true, fixture.scenarios[name]);
            const played = PlayedDamage(fixture.effects[name], options, true, fixture.scenarios[name]);
            assert.deepEqual(shownDamages(rows), played);
        }
    });
}
