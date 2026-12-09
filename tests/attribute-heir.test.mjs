// A retired attribute id resolves to the heir its authored migration names; a live id to itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ActiveAttributeIds, AttributeHeir } from '../src/model/attributeCatalog.js';
import { attributeRules } from '../src/content/generated/attributeRules.js';

test('every retired attribute id resolves to its authored heir', () =>
{
    for (const migration of attributeRules.migrations)
    {
        for (const retired of migration.from)
        {
            assert.equal(AttributeHeir(retired), migration.to);
        }
    }
});

test('a live attribute id resolves to itself', () =>
{
    for (const id of ActiveAttributeIds())
    {
        assert.equal(AttributeHeir(id), id);
    }
});
