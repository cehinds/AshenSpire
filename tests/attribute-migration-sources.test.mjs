// The migration wizard's source dropdown lists current, retired and draft ids once each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    MigrationSourceItems,
} from '../tools/score-studio/studio/attributeMigrationSources.js';

const fixturePath = fileURLToPath(
    new URL('./fixtures/attribute-migration-sources.json', import.meta.url),
);
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));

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
