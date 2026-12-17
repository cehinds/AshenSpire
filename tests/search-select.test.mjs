import test from 'node:test';
import assert from 'node:assert/strict';
import {
    FilterOptions,
    ListIdsOf,
    ListValue,
    OptionsOfEntries,
    PointFromIds,
    PointIds,
    PointOptions,
    StepActive,
    ToggleIds,
    ValueText,
} from '../tools/score-studio/contentEditor/formKit/searchSelectModel.js';
import fixture from './fixtures/search-select.json' with { type: 'json' };
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import editor from '../tools/score-studio/contentEditor/contentEditor.json' with { type: 'json' };

const [
    filterTitle,
    toggleTitle,
    stepTitle,
    pointTitle,
    listTitle,
    textTitle,
    savedTitle,
    iconTitle,
    sigilTitle,
] = fixture.titles;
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

test(savedTitle, () =>
{
    const saved = fixture.saved;
    const section = editor.sections.find((entry) => entry.id === saved.section);
    const field = section.fields.find((entry) => entry.path === saved.fieldPath);
    const options = field.options.map((option) => ({ ...option }));
    const ids = options.map((option) => option.id);
    const chosen = ListIdsOf(saved.value);

    assert.deepEqual(chosen, saved.list);
    assert.ok(ValueText(options, chosen, field.offLabel).includes(saved.shownPart));
    assert.deepEqual(ListIdsOf(saved.blank), saved.none);
    assert.equal(ListValue(chosen, ids, false), saved.value);
    assert.equal(ListValue(saved.none, ids, false), saved.blank);
});

test(iconTitle, () =>
{
    const options = OptionsOfEntries(fixture.iconEntries, fixture.iconField);

    assert.deepEqual(options.map((option) => option.icon), fixture.expectedIcons);
    assert.deepEqual(options.map((option) => option.label), fixture.expectedLabels);
});

function sigilFields(node, found = [])
{
    if (Array.isArray(node))
    {
        node.forEach((item) => sigilFields(item, found));
    }
    else if (node && typeof node === fixture.objectType)
    {
        if (node.path && JSON.stringify(node.from ?? {}).includes(fixture.sigilSource))
        {
            found.push(node);
        }
        Object.values(node).forEach((item) => sigilFields(item, found));
    }

    return found;
}

test(sigilTitle, () =>
{
    const base = fileURLToPath(new URL(fixture.editorFolder, import.meta.url));
    const fields = fixture.sectionFiles.flatMap((file) =>
        sigilFields(JSON.parse(readFileSync(base + file, fixture.encoding))));

    assert.ok(fields.length > 0);
    fields.filter((field) => !fixture.skipTypes.includes(field.type)).forEach((field) =>
    {
        assert.equal(field.type, fixture.iconType, field.path);
        assert.ok(field.iconFrom, field.path);
    });
});
