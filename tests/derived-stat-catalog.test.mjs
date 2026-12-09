// The derived-stat id lists come from the catalog and match what the code listed before it.
import test from 'node:test';
import assert from 'node:assert/strict';
import idSets from './fixtures/derived-stat-id-sets.json' with { type: 'json' };
import {
    DERIVED_STAT_IDS,
    derivedStatIdsFor,
} from '../src/model/derivedStats.js';

test(idSets.names.wiredIds, () =>
{
    assert.deepEqual([...DERIVED_STAT_IDS], idSets.DERIVED_STAT_IDS);
});

test(idSets.names.versionIds, () =>
{
    for (const [version, expected] of Object.entries(idSets.byVersion))
    {
        const actual = JSON.stringify(derivedStatIdsFor(Number(version)));
        assert.equal(actual, JSON.stringify(expected), version);
    }
});
