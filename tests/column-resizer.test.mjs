// The column resizer's pure helpers: clamping, the grid template and the next prefs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/column-resizer.json' with { type: 'json' };
import {
    ClampColumnWidth,
    ColumnTemplate,
    WithColumnToggled,
    WithColumnWidth,
} from '../tools/score-studio/studio/kit/components/columnResizer.js';

const columnById = id => fixture.columns.find(column => column.id === id);

for (const clampCase of fixture.clampCases)
{
    test(clampCase.name, () =>
    {
        const column = columnById(clampCase.column);
        assert.equal(ClampColumnWidth({
            width: clampCase.width,
            column,
        }), clampCase.expected);
    });
}

for (const templateCase of fixture.templateCases)
{
    test(templateCase.name, () =>
    {
        assert.equal(ColumnTemplate({
            columns: fixture.columns,
            prefs: templateCase.prefs,
            narrow: templateCase.narrow,
            spacerTrack: fixture.spacerTrack,
        }), templateCase.expected);
    });
}

for (const fluidCase of fixture.fluidCases)
{
    test(fluidCase.name, () =>
    {
        assert.equal(ColumnTemplate({
            columns: fixture.fluidColumns,
            prefs: fluidCase.prefs,
            spacerTrack: fixture.spacerTrack,
        }), fluidCase.expected);
    });
}

for (const prefsCase of fixture.prefsCases)
{
    test(prefsCase.name, () =>
    {
        const column = columnById(prefsCase.column);
        const next = prefsCase.action === fixture.actions.width
            ? WithColumnWidth({
                prefs: prefsCase.prefs,
                column,
                width: prefsCase.width,
            })
            : WithColumnToggled({
                prefs: prefsCase.prefs,
                column,
            });
        assert.deepEqual(next, prefsCase.expected);
    });
}
