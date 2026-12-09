// The Governs field reads and writes which stat rows carry an attribute's weight.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-governed-stats.json' with { type: 'json' };
import {
    GovernedStats,
    SetGovernedStats,
} from '../tools/score-studio/studio/attributeGovernedStats.js';

for (const readCase of fixture.readCases)
{
    test(`governed stats of ${readCase.attributeId}`, () =>
    {
        assert.deepEqual(GovernedStats(fixture.rules, readCase.attributeId), readCase.expected);
    });
}

for (const setCase of fixture.setCases)
{
    test(setCase.name, () =>
    {
        const before = structuredClone(fixture.rules);
        const next = SetGovernedStats(
            fixture.rules,
            setCase.attributeId,
            setCase.statIds,
            fixture.defaultWeight,
        );
        assert.deepEqual(next, setCase.expected);
        assert.notEqual(next, fixture.rules);
        assert.deepEqual(fixture.rules, before);
        assert.equal(JSON.stringify(next), JSON.stringify(setCase.expected));
    });
}
