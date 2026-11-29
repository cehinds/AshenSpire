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
const NEWER_OPTIONS = [
    'skipKeys',
    'groupType',
    'noteKey',
];

function usesNewerOptions(field)
{
    return NEWER_OPTIONS.some((option) => option in field);
}

test('the baseline covers every map field that uses none of the newer options', () =>
{
    const plainFields = MapFieldsOf(EDITOR_CONFIG, (field) => !usesNewerOptions(field));
    const named = plainFields.map(({ where }) => where);
    assert.deepEqual(named.sort(), Object.keys(FIXTURE.drawn).sort());
});

test('each plain map field draws the same tree as before the newer options', () =>
{
    const plainFields = MapFieldsOf(EDITOR_CONFIG, (item) => !usesNewerOptions(item));
    for (const { where, field } of plainFields)
    {
        const value = structuredClone(FIXTURE.valuesByType[field.valueType]);
        const drawn = WithMapControl(
            field,
            value,
            (control) => DrawnTree(control),
        );
        assert.deepEqual(
            drawn,
            FIXTURE.drawn[where],
            where,
        );
    }
});
