// A map field with keysFrom draws one row per name in the source plus extraKeys.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DrawnTree, WithMapControl } from './helpers/content-editor-map-render.mjs';
import FIXTURE from './fixtures/content-editor-map-keys-from.json' with { type: 'json' };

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

function drawnRows(stored)
{
    return WithMapControl(
        FIXTURE.field,
        structuredClone(stored),
        rowNames,
        optionsOf,
    );
}

test(FIXTURE.titles.rows, () =>
{
    assert.deepEqual(drawnRows(FIXTURE.stored), FIXTURE.expectedRows);
});

test(FIXTURE.titles.empty, () =>
{
    assert.deepEqual(drawnRows(FIXTURE.emptyStored), FIXTURE.expectedEmptyRows);
});

test(FIXTURE.titles.pick, () =>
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
            select.dispatchEvent(FIXTURE.changeEvent);
            return changes.at(-1);
        },
        optionsOf,
    );
    assert.deepEqual(written, FIXTURE.expectedWritten);
});
