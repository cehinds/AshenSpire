// The combobox rules: ids to nested sorted groups, and closest-match ranking.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadTestFixture } from './helpers/test-fixture.mjs';
import {
    BuildTree,
    MatchScore,
    PathOf,
    RankChoices,
} from '../tools/score-studio/studio/workspace/kit/comboBoxModel.js';

const fixture = ReadTestFixture('studio-combo-box.json');

test('an id splits into its parents and its own word', () =>
{
    for (const { id, path } of fixture.paths)
    {
        assert.deepEqual(PathOf(id, fixture.prefixes), path, id);
    }
});

test('groups nest by path and every level is alphabetical', () =>
{
    const root = BuildTree(fixture.choices, fixture.prefixes);
    assert.deepEqual(root.children.map((child) => child.label), fixture.treeLabels);
    const targeting = root.children.find((child) => child.label === 'targeting');
    assert.deepEqual(targeting.items.map((item) => item.label), fixture.targetingItems);
    const deep = root.children[0].children[0];
    assert.deepEqual(deep.path, fixture.deepPath);
});

test('closer matches score higher and a non-match scores nothing', () =>
{
    const { texts, query, scores } = fixture.ranking;
    assert.deepEqual(texts.map((text) => MatchScore(query, text)), scores);
});

test('ranked choices put the closest first', () =>
{
    const { query, order } = fixture.ranked;
    const ranked = RankChoices(fixture.choices, query).map((choice) => choice.label);
    assert.deepEqual(ranked.slice(0, order.length), order);
});
