// The migration wizard's source dropdown lists current, retired and draft ids once each.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-migration-sources.json' with { type: 'json' };
import {
    MigrationSourceItems,
    MigrationTargetItems,
} from '../tools/score-studio/studio/attributeMigrationSources.js';

for (const testCase of fixture.cases)
{
    test(testCase.name, () =>
    {
        const items = MigrationSourceItems(
            testCase.attributes,
            testCase.migrations,
            testCase.mappings,
        );
        assert.deepEqual(items, testCase.expected);
    });
}

for (const testCase of fixture.targetCases)
{
    test(testCase.name, () =>
    {
        const items = MigrationTargetItems(testCase.attributes, testCase.mappings);
        assert.deepEqual(items, testCase.expected);
    });
}
