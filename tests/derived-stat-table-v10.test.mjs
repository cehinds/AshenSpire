// The shipped derived-stat table is at ruleset 10 and prices every class exactly as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/derived-stat-table-v10.json' with { type: 'json' };
import studioKit from '../tools/score-studio/studio/kit/systemsStudio.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    derivedStatPresentationProblems,
    deriveStat,
    resolveDerivedStatRules,
} from '../src/model/derivedStats.js';
import { DefaultAttributeIds } from '../src/model/attributeIds.js';
import { WithCurrentDerivedRuleset } from '../tools/score-studio/studio/derivedRulesetStamp.js';

const attributeIds = DefaultAttributeIds();
const table = contentBundle.derivedStatRules;

test(fixture.names.version, () =>
{
    assert.equal(table.rulesetVersion, fixture.shippedVersion);
    assert.equal(studioKit.attributeDefaults.derivedRulesetVersion, fixture.shippedVersion);
    assert.deepEqual(derivedStatPresentationProblems(table), []);
});

test(fixture.names.presentation, () =>
{
    for (const row of Object.values(table.presentation))
    {
        assert.ok(row.shortLabel);
        assert.ok(fixture.groups.includes(row.group));
    }
});

function legacyCopy()
{
    const legacy = structuredClone(table);
    legacy.rulesetVersion = fixture.legacyVersion;
    for (const row of Object.values(legacy.presentation))
    {
        for (const field of fixture.presentationExtras)
        {
            delete row[field];
        }
    }
    return legacy;
}

test(fixture.names.unchanged, () =>
{
    const registries = createRegistries(contentBundle);
    const authored = resolveDerivedStatRules(table, { attributeIds });
    const legacy = resolveDerivedStatRules(legacyCopy(), { attributeIds });
    for (const classDef of registries.classes.all())
    {
        for (const points of Object.values(fixture.attributeSets))
        {
            const attributes = Object.fromEntries(attributeIds.map(id => [id, points]));
            for (const level of fixture.levels)
            {
                for (const statId of fixture.statIds)
                {
                    const options = { attributes, classDef, level };
                    const now = deriveStat(authored, statId, options).value;
                    const before = deriveStat(legacy, statId, options).value;
                    assert.equal(now, before, statId);
                }
            }
        }
    }
});

test(fixture.names.stamp, () =>
{
    for (const stampCase of fixture.stampCases)
    {
        const result = WithCurrentDerivedRuleset(stampCase.data, stampCase.current);
        const stamped = result.derivedStatRules?.rulesetVersion ?? null;
        assert.equal(stamped, stampCase.expectedVersion, stampCase.name);
    }
});
