// The derived-stat catalog drives the id lists and the ruleset-10 custom-row vocabulary.
import test from 'node:test';
import assert from 'node:assert/strict';
import idSets from './fixtures/derived-stat-id-sets.json' with { type: 'json' };
import customCases from './fixtures/derived-stat-custom-rows.json' with { type: 'json' };
import shippedTable from '../games/ashenspire/content/derivedStatRules.json' with { type: 'json' };
import {
    DERIVED_STAT_IDS,
    DERIVED_STAT_RULESET_VERSIONS,
    derivedStatIdsFor,
    derivedStatPresentationProblems,
    derivedStatRuleProblems,
} from '../src/model/derivedStats.js';
import { DefaultAttributeIds } from '../src/model/attributeIds.js';

const ruleOptions = {
    attributeIds: DefaultAttributeIds(),
    classFields: customCases.classFields,
};

function valueOf(patch)
{
    return patch.valueFrom ? structuredClone(customCases[patch.valueFrom]) : patch.value;
}

// The shipped table carries ruleset-10 presentation fields; a ruleset-9 copy must not.
function dropPresentationExtras(table)
{
    for (const row of Object.values(table.presentation))
    {
        for (const field of customCases.shippedPresentationExtras)
        {
            delete row[field];
        }
    }
}

function patchedTable(patches, rulesetVersion)
{
    const table = structuredClone(shippedTable);
    table.rulesetVersion = rulesetVersion;
    if (rulesetVersion === customCases.legacyVersion)
    {
        dropPresentationExtras(table);
    }
    for (const patch of patches)
    {
        const parent = patch.path.slice(0, -1).reduce((node, key) => node[key], table);
        parent[patch.path.at(-1)] = valueOf(patch);
    }
    return table;
}

function contentProblems(table)
{
    return [
        ...derivedStatRuleProblems(table, ruleOptions),
        ...derivedStatPresentationProblems(table),
    ];
}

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

test(customCases.names.versionListed, () =>
{
    assert.ok(DERIVED_STAT_RULESET_VERSIONS.includes(customCases.customVersion));
});

test(customCases.names.acceptedAtCustom, () =>
{
    for (const accepted of customCases.acceptedCases)
    {
        const legacy = contentProblems(patchedTable(accepted.patches, customCases.legacyVersion));
        assert.ok(legacy.length > 0, accepted.name);
        const custom = contentProblems(patchedTable(accepted.patches, customCases.customVersion));
        assert.deepEqual(custom, [], accepted.name);
    }
});

test(customCases.names.refusedAtCustom, () =>
{
    for (const refused of customCases.refusedCases)
    {
        const problems = contentProblems(patchedTable(refused.patches, customCases.customVersion));
        const found = problems.find(problem => problem.path === refused.path);
        assert.ok(found, refused.name);
        assert.ok(found.msg.includes(refused.msg), refused.name);
    }
});

test(customCases.names.refusedAtLegacy, () =>
{
    for (const refused of customCases.refusedCases)
    {
        if (refused.customOnly)
        {
            continue;
        }

        const problems = contentProblems(patchedTable(refused.patches, customCases.legacyVersion));
        assert.ok(problems.length > 0, refused.name);
    }
});

test(customCases.names.snapshotDoor, () =>
{
    for (const accepted of customCases.snapshotCases.accepted)
    {
        const table = patchedTable([accepted], customCases.customVersion);
        const snapshotOptions = { ...ruleOptions, unified: true, carriers: true };
        assert.deepEqual(derivedStatRuleProblems(table, snapshotOptions), []);
    }
});

test(customCases.names.snapshotDoorRefuses, () =>
{
    for (const refused of customCases.snapshotCases.refused)
    {
        const table = patchedTable([refused], customCases.customVersion);
        const snapshotOptions = { ...ruleOptions, unified: true, carriers: true };
        assert.ok(derivedStatRuleProblems(table, snapshotOptions).length > 0);
    }
});
