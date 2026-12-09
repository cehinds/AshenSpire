// A retired attribute id resolves to the heir its authored migration names; a live id to itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/retired-attribute-heir.json' with { type: 'json' };
import { ActiveAttributeIds, AttributeHeir } from '../src/model/attributeCatalog.js';
import { attributeRules } from '../src/content/generated/attributeRules.js';

const { names } = fixture;

test(names.retiredToHeir, () =>
{
    for (const migration of attributeRules.migrations)
    {
        for (const retired of migration.from)
        {
            assert.equal(AttributeHeir(retired), migration.to);
        }
    }
});

test(names.liveToSelf, () =>
{
    for (const id of ActiveAttributeIds())
    {
        assert.equal(AttributeHeir(id), id);
    }
});
