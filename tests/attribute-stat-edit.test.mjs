// Adding and removing a custom stat: ids, checks, the table that results and what points at it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-stat-edit.json' with { type: 'json' };
import { CustomRowProblems } from '../src/model/derivedStatCustomRows.js';
import {
    NewStatProblems,
    ShortLabelFromLabel,
    StatFieldsFromForm,
    StatIdFromLabel,
    StatReferences,
    WithStatAdded,
    WithStatRemoved,
} from '../tools/score-studio/studio/attributeStatEdit.js';

const { table, attributeIds } = fixture;

test(fixture.names.ids, () =>
{
    for (const entry of fixture.ids)
    {
        assert.equal(StatIdFromLabel(entry.label), entry.id, entry.label);
    }
});

test(fixture.names.idLength, () =>
{
    assert.ok(StatIdFromLabel(fixture.longLabel).length <= fixture.idMaxLength);
});

for (const problemCase of fixture.problemCases)
{
    test([fixture.names.problems, problemCase.name].join(fixture.nameJoin), () =>
    {
        const problems = NewStatProblems({
            fields: {
                ...fixture.fields.good,
                ...problemCase.set,
            },
            table,
            attributeIds,
        });
        assert.deepEqual(problems, problemCase.expected);
    });
}

test(fixture.names.add, () =>
{
    const before = structuredClone(table);
    const next = WithStatAdded({
        table,
        fields: fixture.fields.good,
    });
    assert.deepEqual(table, before);
    assert.deepEqual(next.rules.addedDamage, {
        base: 0,
        perLevel: 0,
        feeds: {
            target: fixture.fields.good.feedTarget,
            per: 1,
        },
    });
    assert.equal(next.presentation.addedDamage.order, fixture.expectedOrder);
    assert.equal(next.presentation.addedDamage.group, fixture.fields.good.group);
    assert.equal(next.presentation.addedDamage.sense, fixture.fields.good.note);
    assert.deepEqual(Object.keys(next.rules), [...Object.keys(table.rules), fixture.fields.good.id]);
});

test(fixture.names.addNoFeed, () =>
{
    const next = WithStatAdded({
        table,
        fields: fixture.fields.noFeed,
    });
    assert.equal(Object.hasOwn(next.rules[fixture.fields.noFeed.id], fixture.feedsField), false);
});

test(fixture.names.validRow, () =>
{
    const next = WithStatAdded({
        table,
        fields: fixture.fields.good,
    });
    assert.deepEqual(CustomRowProblems(next, attributeIds), []);
});

test(fixture.names.remove, () =>
{
    const added = WithStatAdded({
        table,
        fields: fixture.fields.good,
    });
    const removed = WithStatRemoved({
        table: added,
        statId: fixture.fields.good.id,
    });
    assert.deepEqual(removed, table);
});

test(fixture.names.references, () =>
{
    for (const [statId, expected] of Object.entries(fixture.references))
    {
        const found = StatReferences({
            statId,
            attributes: fixture.attributes,
        });
        assert.deepEqual(found, expected, statId);
    }
});

test(fixture.names.form, () =>
{
    const formData = new FormData();
    Object.entries(fixture.formData).forEach(([name, value]) => formData.set(name, value));
    const fields = StatFieldsFromForm(formData);
    for (const [name, value] of Object.entries(fixture.formExpected))
    {
        assert.equal(fields[name], value, name);
    }
});

test(fixture.names.shorts, () =>
{
    for (const entry of fixture.shorts)
    {
        assert.equal(ShortLabelFromLabel(entry.label), entry.short, entry.label);
    }
});
