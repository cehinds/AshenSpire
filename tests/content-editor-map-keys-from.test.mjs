// A map field with keysFrom draws one row per name in the source plus extraKeys.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DrawnTree, WithMapControl } from './helpers/content-editor-map-render.mjs';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-map-keys-from.json', import.meta.url),
    TEXT_ENCODING,
));

function optionsOf(source)
{
    return source === FIXTURE.field.keysFrom
        ? FIXTURE.stances
        : source.options;
}

function rowNames(control)
{
    const tree = DrawnTree(control);
    return tree.children.map((row) => row.children[0].text);
}

test('every name in the source and extraKeys gets a row, stored extras after', () =>
{
    const names = WithMapControl(
        FIXTURE.field,
        structuredClone(FIXTURE.stored),
        rowNames,
        optionsOf,
    );
    assert.deepEqual(names, FIXTURE.expectedRows);
});

test('an empty map still draws every row', () =>
{
    const names = WithMapControl(
        FIXTURE.field,
        structuredClone(FIXTURE.emptyStored),
        rowNames,
        optionsOf,
    );
    assert.deepEqual(names, FIXTURE.expectedEmptyRows);
});

test('picking a value in a row writes the map with that key added', () =>
{
    const written = WithMapControl(
        FIXTURE.field,
        structuredClone(FIXTURE.stored),
        (control, changes) =>
        {
            const row = control.children.find((child) =>
                child.children[0].textContent === FIXTURE.pickedRow);
            const select = row.children[1];
            select.value = FIXTURE.pickedValue;
            select.dispatchEvent({ type: 'change' });
            return changes.at(-1);
        },
        optionsOf,
    );
    assert.deepEqual(written, FIXTURE.expectedWritten);
});
