// Every map field in contentEditor.json without the newer map options draws as it did before them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';
import { MapFieldsOf } from './helpers/content-editor-map-fields.mjs';
import { DrawnTree, WithMapControl } from './helpers/content-editor-map-render.mjs';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-map-parity.json', import.meta.url),
    TEXT_ENCODING,
));
const NEWER_OPTIONS = FIXTURE.newerOptions;
const EXPECTED = FIXTURE.drawn.flatMap(({ fields, tree }) =>
    fields.map((where) => [where, tree]));
const TREE_BY_FIELD = new Map(EXPECTED);

function usesNewerOptions(field)
{
    return NEWER_OPTIONS.some((option) => option in field);
}

function plainMapFields()
{
    return MapFieldsOf(EDITOR_CONFIG, (field) => !usesNewerOptions(field));
}

test('the baseline covers every map field that uses none of the newer options', () =>
{
    const named = plainMapFields().map(({ where }) => where);
    assert.equal(TREE_BY_FIELD.size, EXPECTED.length);
    assert.deepEqual(named.sort(), [...TREE_BY_FIELD.keys()].sort());
});

test('each plain map field draws the same tree as before the newer options', () =>
{
    for (const { where, field } of plainMapFields())
    {
        const value = structuredClone(FIXTURE.valuesByType[field.valueType]);
        assert.ok(value && Object.keys(value).length, where);
        const drawn = WithMapControl(
            field,
            value,
            (control) => DrawnTree(control),
        );
        assert.deepEqual(
            drawn,
            TREE_BY_FIELD.get(where),
            where,
        );
    }
});

test(FIXTURE.titles.headAdd, () =>
{
    const { field } = plainMapFields()[0];
    const value = structuredClone(FIXTURE.valuesByType[field.valueType]);
    WithMapControl(field, value, (control) =>
    {
        assert.ok(control.headAction);
        assert.equal(control.headAction.className, FIXTURE.addHeadClass);
    });
});
