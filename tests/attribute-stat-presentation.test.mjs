// The Studio reads stat labels, order and groups from the table's presentation block.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-stat-presentation.json' with { type: 'json' };
import studioKit from '../tools/score-studio/studio/kit/systemsStudio.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import {
    GroupsWithRuleIds,
    PresentedRuleIds,
    StatLabels,
    StatShortLabels,
} from '../tools/score-studio/studio/attributeStatPresentation.js';

const { expected, table } = fixture;

test(fixture.names.labels, () =>
{
    const labels = StatLabels(table);
    assert.deepEqual(labels, expected.labels);
    assert.deepEqual(StatShortLabels(table), expected.shortLabels);
});

test(fixture.names.order, () =>
{
    assert.deepEqual(PresentedRuleIds(table), expected.ruleIds);
});

test(fixture.names.groups, () =>
{
    const grouped = GroupsWithRuleIds({
        table,
        groups: fixture.groups,
    });
    const summary = grouped.map(group => (
        {
            id: group.id,
            ruleIds: group.ruleIds,
        }
    ));
    assert.deepEqual(summary, expected.groups);
});

test(fixture.names.noNames, () =>
{
    const text = JSON.stringify(studioKit);
    for (const key of fixture.removedConfigKeys)
    {
        assert.equal(text.includes([fixture.quote, key, fixture.quote].join(fixture.noJoin)), false, key);
    }
    for (const group of studioKit.attributeDefaults.formulaView.groups)
    {
        assert.equal(Object.hasOwn(group, fixture.retiredGroupField), false);
    }
});

test(fixture.names.shipped, () =>
{
    const known = new Set([
        ...studioKit.attributeDefaults.formulaView.groups.map(group => group.id),
        studioKit.attributeDefaults.formulaView.otherGroup.id,
    ]);
    for (const entry of Object.values(contentBundle.derivedStatRules.presentation))
    {
        assert.ok(known.has(entry.group), entry.group);
    }
});
