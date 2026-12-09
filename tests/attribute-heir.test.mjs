// A retired attribute id resolves to the heir its authored migration names; a live id to itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/retired-attribute-heir.json' with { type: 'json' };
import {
    ActiveAttributeIds,
    AttributeHeir,
    RETIRED_INTELLIGENCE,
} from '../src/model/attributeCatalog.js';
import { ChangeAttribute, LiveAttribute } from '../src/engine/liveStats.js';
import { fight } from './elementFixture.mjs';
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

test(names.retiredBoost, () =>
{
    const { combat, player } = fight();
    const heir = AttributeHeir(RETIRED_INTELLIGENCE);
    const before = LiveAttribute(player, heir, combat);
    assert.equal(ChangeAttribute(combat, player, RETIRED_INTELLIGENCE, fixture.boost), true);
    assert.equal(LiveAttribute(player, heir, combat), before + fixture.boost);
});
