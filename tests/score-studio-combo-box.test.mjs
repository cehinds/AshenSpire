// The combobox rules: ids to nested sorted groups, and closest-match ranking.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/studio-combo-box.json' with { type: 'json' };
import {
    BuildTree,
    MatchScore,
    PathOf,
    RankChoices,
} from '../tools/score-studio/studio/workspace/kit/comboBoxModel.js';

test(fixture.tests.splitPath, () =>
{
    for (const { id, path } of fixture.paths)
    {
        assert.deepEqual(PathOf(id, fixture.prefixes), path, id);
    }
});

test(fixture.tests.nestGroups, () =>
{
    const root = BuildTree(fixture.choices, fixture.prefixes);
    assert.deepEqual(root.children.map((child) => child.label), fixture.treeLabels);
    const targeting = root.children.find((child) => child.label === fixture.targetingGroup);
    assert.deepEqual(targeting.items.map((item) => item.label), fixture.targetingItems);
    const deep = root.children[0].children[0];
    assert.deepEqual(deep.path, fixture.deepPath);
});

test(fixture.tests.matchScores, () =>
{
    const { texts, query, scores } = fixture.ranking;
    assert.deepEqual(texts.map((text) => MatchScore(query, text)), scores);
});

test(fixture.tests.rankedOrder, () =>
{
    const { query, order } = fixture.ranked;
    const ranked = RankChoices(fixture.choices, query).map((choice) => choice.label);
    assert.deepEqual(ranked.slice(0, order.length), order);
});
