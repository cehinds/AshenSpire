// The Layers panel's pure rules: order, reorder, drop, solo, range, search and opacity.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import cases from './fixtures/layers-model.json' with { type: 'json' };
import {
    DropMove,
    OpacityFromPercent,
    OrderRows,
    PercentFromOpacity,
    RangeKeys,
    ReorderZ,
    SoloStates,
    VisibleRows,
} from '../tools/score-studio/studio/workspace/layers/layersModel.js';

const { titles } = cases;
const siblings = cases.rows.filter((row) => !row.parentKey);

test(titles.order, () =>
{
    assert.deepEqual(OrderRows(cases.rows).map((row) => row.key), cases.orderExpected);
});

test(titles.reorder, () =>
{
    Object.entries(cases.moves).forEach(([move, expected]) =>
    {
        assert.deepEqual(ReorderZ(siblings, expected.key, move), expected.expected, move);
    });
});

test(titles.drop, () =>
{
    const { key, target, after, expected } = cases.drop;
    assert.deepEqual(DropMove(cases.unsetOrderSiblings, key, target, after), expected);
});

test(titles.solo, () =>
{
    const rows = siblings;
    const first = SoloStates(rows, cases.solo.key, null, cases.states);
    cases.solo.afterSoloHidden.forEach((key) => assert.equal(first.states[key], cases.states.hide));
    const second = SoloStates(rows, cases.solo.key, first.solo, cases.states);
    assert.deepEqual(second.states, cases.solo.restored);
    assert.equal(second.solo, null);
});

test(titles.range, () =>
{
    const { shown, from, to, expected, unknown } = cases.range;
    assert.deepEqual(RangeKeys(shown, from, to), expected);
    assert.deepEqual(RangeKeys(shown, to, from), cases.range.reverseExpected);
    assert.deepEqual(RangeKeys(shown, unknown, to), [to]);
});

test(titles.search, () =>
{
    const { needle, foldedKey, keptKeys, keptFolded } = cases.search;
    const found = VisibleRows(cases.rows, { folded: new Set(), search: needle });
    assert.deepEqual(found.map((row) => row.key).sort(), keptKeys.slice().sort());
    const folded = VisibleRows(cases.rows, { folded: new Set([foldedKey]), search: needle });
    assert.deepEqual(folded.map((row) => row.key), keptFolded);
});

test(titles.opacity, () =>
{
    const o = cases.opacity;
    assert.equal(OpacityFromPercent(o.percent, o.full), o.expected);
    assert.equal(OpacityFromPercent(o.over, o.full), o.overExpected);
    assert.equal(OpacityFromPercent(o.under, o.full), o.underExpected);
    assert.equal(PercentFromOpacity(o.back, o.full), o.backPercent);
});
