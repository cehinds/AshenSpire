import test from 'node:test';
import assert from 'node:assert/strict';
import {
    FilterOptions,
    PointFromIds,
    PointIds,
    PointOptions,
    StepActive,
    ToggleIds,
    ValueText,
} from '../tools/score-studio/contentEditor/formKit/searchSelectModel.js';
import fixture from './fixtures/search-select.json' with { type: 'json' };

const [filterTitle, toggleTitle, stepTitle, pointTitle, listTitle, textTitle] = fixture.titles;
const idsOf = (options) => options.map((option) => option.id);

test(filterTitle, () =>
{
    for (const { query, ids } of fixture.queries)
    {
        assert.deepEqual(idsOf(FilterOptions(fixture.options, query)), ids, query);
    }
});

test(toggleTitle, () =>
{
    for (const { chosen, id, multi, result } of fixture.toggles)
    {
        assert.deepEqual(ToggleIds(chosen, id, multi), result);
    }
});

test(stepTitle, () =>
{
    for (const { active, step, count, result } of fixture.steps)
    {
        assert.equal(StepActive(active, step, count), result);
    }
});

test(pointTitle, () =>
{
    const { stored, ids, cleared, chosen } = fixture.point;

    assert.deepEqual(PointIds(stored), ids);
    assert.deepEqual(PointFromIds(stored, []), cleared);
    assert.deepEqual(PointFromIds(stored, [fixture.point.chosenId]), chosen);
});

test(listTitle, () =>
{
    const { field, count, first, centre } = fixture.point;
    const options = PointOptions(field);

    assert.equal(options.length, count);
    assert.equal(options[0].id, first.id);
    assert.equal(options[0].label, first.label);
    assert.equal(options.find((option) => option.id === centre.id).label, centre.label);
});

test(textTitle, () =>
{
    const { offLabel, none, one, oneText, two, twoText, three, threeText } = fixture.text;

    assert.equal(ValueText(fixture.options, none, offLabel), offLabel);
    assert.equal(ValueText(fixture.options, one, offLabel), oneText);
    assert.equal(ValueText(fixture.options, two, offLabel), twoText);
    assert.equal(ValueText(fixture.options, three, offLabel), threeText);
});
