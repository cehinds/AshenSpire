// The column grid's rules: filters, sort, distinct values, widths and the saved layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadTestFixture } from './helpers/test-fixture.mjs';
import {
    ApplyGrid,
    ClampWidth,
    DefaultHidden,
    DistinctValues,
    IsFiltered,
    NewViewState,
    NextSort,
    ReadSavedGrid,
    SortDirection,
    TogglePickedList,
    AllCheckState,
    DroppedColumns,
    WriteSavedGrid,
} from '../tools/score-studio/studio/workspace/kit/columnGridModel.js';

const fixture = ReadTestFixture('studio-column-grid.json');
const { columns, rows, expect } = fixture;
const valueOf = (row, key) => row[key];

function names(view)
{
    return ApplyGrid({
        rows,
        columns,
        state: view,
        valueOf,
    }).map((row) => row.name);
}

function columnOf(key)
{
    return columns.find((column) => column.key === key);
}

test('with no sort or filter the rows keep their order', () =>
{
    assert.deepEqual(names(NewViewState()), rows.map((row) => row.name));
});

test('sorting runs both ways from a click', () =>
{
    const view = NewViewState();
    view.sort = NextSort(null, fixture.sortKey);
    assert.equal(view.sort.direction, SortDirection.ascending);
    assert.deepEqual(names(view), expect.ascending);
    view.sort = NextSort(view.sort, fixture.sortKey);
    assert.deepEqual(names(view), expect.descending);
});

test('a picked value list, a contains box and a multi-value status each filter', () =>
{
    const view = NewViewState();
    view.picked.type = fixture.view.pickedType;
    assert.deepEqual(names(view), expect.pickedType);
    assert.equal(IsFiltered(view, 'type'), true);
    const contains = NewViewState();
    contains.contains.name = fixture.view.containsName;
    assert.deepEqual(names(contains), expect.containsName);
    const status = NewViewState();
    status.picked.status = fixture.view.pickedStatus;
    assert.deepEqual(names(status), expect.pickedStatus);
});

test('distinct values count each row and each status value', () =>
{
    assert.deepEqual(DistinctValues(rows, columnOf('type'), valueOf), expect.typeCounts);
    assert.equal(DistinctValues(rows, columnOf('status'), valueOf).length, expect.statusCounts);
});

test('widths stay between the column minimum and the largest allowed', () =>
{
    const { low, high, largest } = fixture.clamp;
    assert.equal(ClampWidth(low, columnOf('type'), largest), expect.clampLow);
    assert.equal(ClampWidth(high, columnOf('type'), largest), expect.clampHigh);
});

test('columns marked hidden start hidden', () =>
{
    assert.deepEqual(DefaultHidden(columns), expect.hiddenDefault);
});

test('a saved layout reads back by grid id', () =>
{
    const store = new Map();
    const storage = {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, value),
    };
    const { key, gridId, value } = fixture.saved;
    assert.equal(ReadSavedGrid(storage, key, gridId), null);
    WriteSavedGrid(storage, key, gridId, value);
    assert.deepEqual(ReadSavedGrid(storage, key, gridId), value);
});

test('the grid reports the visible rows after a filter, not while the table is first drawn', async () =>
{
    const { installDom, rewardDom } = await import('./helpers/dom.mjs');
    const dom = rewardDom();
    dom.document.head = dom.document.createElement('head');
    const restore = installDom(dom);
    try
    {
        const { ColumnGrid } = await import('../tools/score-studio/studio/workspace/kit/columnGrid.js');
        const reported = [];
        const grid = new ColumnGrid({
            id: fixture.saved.gridId,
            columns,
            valueOf,
            storage: null,
            onRowsChange: (visible) => reported.push(visible.map((row) => row.name)),
        });
        grid.Table({
            rows,
            renderCell: () => null,
        });
        assert.deepEqual(reported, []);
        grid.SetPicked('type', fixture.view.pickedType);
        assert.deepEqual(reported, [expect.pickedType]);
    }
    finally
    {
        restore();
    }
});

test('the (All) box follows single value changes: all, mixed after one unticked, all again on click', () =>
{
    const all = DistinctValues(rows, columnOf('type'), valueOf).map((entry) => entry.value);
    let picked = null;
    assert.equal(AllCheckState(picked, all), true);
    picked = TogglePickedList(picked, all[0], false, all);
    assert.equal(AllCheckState(picked, all), null);
    assert.equal(picked.length, all.length - 1);
    picked = TogglePickedList(picked, all[1], false, all);
    assert.equal(AllCheckState(picked, all), false);
    picked = null;
    const state = NewViewState();
    state.picked.type = picked;
    assert.deepEqual(names(state), rows.map((row) => row.name));
});

test('columns drop in the configured order until the minimums fit, and return as it widens', () =>
{
    const sized = [
        { key: 'name', min: 100 },
        { key: 'type', min: 50 },
        { key: 'status', min: 70 },
    ];
    const dropOrder = ['type', 'status'];
    const dropFor = (available) => DroppedColumns({
        columns: sized,
        minimumOf: (column) => column.min,
        available,
        dropOrder,
    });
    assert.deepEqual(dropFor(220), []);
    assert.deepEqual(dropFor(200), ['type']);
    assert.deepEqual(dropFor(120), ['type', 'status']);
    assert.deepEqual(dropFor(50), ['type', 'status']);
});
