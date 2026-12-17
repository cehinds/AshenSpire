// Custom rows survive the resolver and the run door; a disabled row is held at its base.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/derived-stat-custom-run.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createSaveManager, createMemoryStorage } from '../src/engine/save.js';
import {
    createRunState,
    initializeRunDerivedStats,
} from '../src/model/state.js';
import {
    createDerivedStatRuleSnapshot,
    deriveStat,
    resolveDerivedStatRules,
    restoreDerivedStatRuleSnapshot,
} from '../src/model/derivedStats.js';
import { DefaultAttributeIds } from '../src/model/attributeIds.js';

const attributeIds = DefaultAttributeIds();

function customTable(disabledIds)
{
    const table = structuredClone(contentBundle.derivedStatRules);
    table.rulesetVersion = fixture.tableVersion;
    table.rules[fixture.customId] = structuredClone(fixture.customRow);
    table.presentation[fixture.customId] = structuredClone(fixture.customPresentation);
    for (const id of disabledIds)
    {
        table.rules[id].enabled = false;
    }
    return table;
}

function registriesFor(table)
{
    return createRegistries({ ...contentBundle, derivedStatRules: table });
}

function boostedAttributes()
{
    return Object.fromEntries(attributeIds.map(id => [id, fixture.attributeBoost]));
}

test(fixture.names.runDoor, () =>
{
    const registries = registriesFor(customTable([fixture.disabledId]));
    const run = createRunState({ registries, classId: fixture.classId, seed: fixture.seed });
    const saves = createSaveManager(createMemoryStorage());
    saves.saveRun(run, null);
    const restored = saves.loadRun(registries);
    assert.ok(restored, JSON.stringify(saves.runStatus()));
    initializeRunDerivedStats(restored, registries);
    const rows = restored.derivedStatRuleSnapshot.rules.rules;
    assert.ok(rows[fixture.customId]);
    assert.equal(rows[fixture.disabledId].enabled, false);
    assert.equal(restored.maxStamina, run.maxStamina);
});

test(fixture.names.heldAtBase, () =>
{
    const registries = registriesFor(customTable([fixture.disabledId]));
    const classDef = registries.classes.get(fixture.classId);
    const rules = resolveDerivedStatRules(registries.derivedStatRules, { attributeIds });
    const base = rules.rules[fixture.disabledId].base;
    for (const level of fixture.levels)
    {
        const receipt = deriveStat(rules, fixture.disabledId, {
            attributes: boostedAttributes(),
            classDef,
            level,
        });
        assert.equal(receipt.value, base, level);
    }
});

test(fixture.names.enabledStillGrows, () =>
{
    const registries = registriesFor(customTable([]));
    const classDef = registries.classes.get(fixture.classId);
    const rules = resolveDerivedStatRules(registries.derivedStatRules, { attributeIds });
    const grown = deriveStat(rules, fixture.disabledId, {
        attributes: boostedAttributes(),
        classDef,
        level: 1,
    });
    assert.ok(grown.value > rules.rules[fixture.disabledId].base);
});

test(fixture.names.heldRowShape, () =>
{
    const table = customTable([fixture.heldRowId]);
    const rules = resolveDerivedStatRules(table, { attributeIds });
    const keys = Object.keys(rules.rules[fixture.heldRowId]).sort();
    assert.deepEqual(keys, fixture.heldRowKeys);
});

test(fixture.names.relicFold, () =>
{
    const table = customTable([fixture.disabledId]);
    const registries = registriesFor(table);
    const classDef = registries.classes.get(fixture.classId);
    const resources = {
        [fixture.disabledId]: {
            flat: fixture.relic.flat,
            attributeTiers: [fixture.relic],
        },
    };
    const snapshot = createDerivedStatRuleSnapshot(table, {
        authority: fixture.authority,
        attributeIds,
        classDef,
        relicModifierReceipt: { resources, damageBySchoolAdd: {}, sources: [] },
    });
    const plain = resolveDerivedStatRules(table, { attributeIds });
    const expected = plain.rules[fixture.disabledId].base + fixture.relic.flat;
    assert.equal(snapshot.rules.rules[fixture.disabledId].base, expected);
});

test(fixture.names.legacyKeeps, () =>
{
    const table = structuredClone(contentBundle.derivedStatRules);
    table.rulesetVersion = fixture.legacyVersion;
    const rules = resolveDerivedStatRules(table, { attributeIds });
    assert.equal(rules.rules[fixture.customId], undefined);
    for (const row of Object.values(rules.rules))
    {
        assert.equal(row.enabled, undefined);
    }
});

test(fixture.names.defaultsGrowth, () =>
{
    const table = customTable([fixture.heldRowId, fixture.disabledId]);
    const registries = registriesFor(table);
    const classDef = registries.classes.get(fixture.classId);
    const options = {
        attributeIds,
        modeModifiers: { defaults: { perLevel: fixture.defaultsPerLevel } },
    };
    const resolved = resolveDerivedStatRules(table, options);
    const snapshot = createDerivedStatRuleSnapshot(table, {
        ...options,
        authority: fixture.authority,
        classDef,
        relicModifierReceipt: null,
    });
    const restored = restoreDerivedStatRuleSnapshot(snapshot, { attributeIds, damageSchools: [] });
    const level = fixture.levels.at(-1);
    for (const rules of [resolved, snapshot.rules, restored.rules])
    {
        for (const statId of [fixture.heldRowId, fixture.disabledId])
        {
            const held = deriveStat(rules, statId, {
                attributes: boostedAttributes(),
                classDef,
                level,
            });
            assert.equal(held.value, held.base, statId);
        }
    }
});
