// The column grid's rules: filters, sort, distinct values, widths and the saved layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/studio-column-grid.json' with { type: 'json' };
import { installDom, rewardDom } from './helpers/dom.mjs';
import { ColumnGrid } from '../tools/score-studio/studio/workspace/kit/columnGrid.js';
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

const { columns, rows, expect, keys, titles, dropCases } = fixture;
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

test(titles.withNoSortOrFilterTheRowsKeepTheirOrder, () =>
{
    assert.deepEqual(names(NewViewState()), rows.map((row) => row.name));
});

test(titles.sortingRunsBothWaysFromAClick, () =>
{
    const view = NewViewState();
    view.sort = NextSort(null, fixture.sortKey);
    assert.equal(view.sort.direction, SortDirection.ascending);
    assert.deepEqual(names(view), expect.ascending);
    view.sort = NextSort(view.sort, fixture.sortKey);
    assert.deepEqual(names(view), expect.descending);
});

test(titles.aPickedValueListAContainsBoxAndAMultival, () =>
{
    const view = NewViewState();
    view.picked.type = fixture.view.pickedType;
    assert.deepEqual(names(view), expect.pickedType);
    assert.equal(IsFiltered(view, keys.type), true);
    const contains = NewViewState();
    contains.contains.name = fixture.view.containsName;
    assert.deepEqual(names(contains), expect.containsName);
    const status = NewViewState();
    status.picked.status = fixture.view.pickedStatus;
    assert.deepEqual(names(status), expect.pickedStatus);
});

test(titles.distinctValuesCountEachRowAndEachStatusV, () =>
{
    assert.deepEqual(DistinctValues(rows, columnOf(keys.type), valueOf), expect.typeCounts);
    assert.equal(DistinctValues(rows, columnOf(keys.status), valueOf).length, expect.statusCounts);
});

test(titles.widthsStayBetweenTheColumnMinimumAndTheL, () =>
{
    const { low, high, largest } = fixture.clamp;
    assert.equal(ClampWidth(low, columnOf(keys.type), largest), expect.clampLow);
    assert.equal(ClampWidth(high, columnOf(keys.type), largest), expect.clampHigh);
});

test(titles.columnsMarkedHiddenStartHidden, () =>
{
    assert.deepEqual(DefaultHidden(columns), expect.hiddenDefault);
});

test(titles.aSavedLayoutReadsBackByGridId, () =>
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

test(titles.theGridReportsTheVisibleRowsAfterAFilter, async () =>
{
    const dom = rewardDom();
    dom.document.head = dom.document.createElement(keys.head);
    const restore = installDom(dom);
    try
    {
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
        grid.SetPicked(keys.type, fixture.view.pickedType);
        assert.deepEqual(reported, [expect.pickedType]);
    }
    finally
    {
        restore();
    }
});

test(titles.theAllBoxFollowsSingleValueChangesAllMix, () =>
{
    const all = DistinctValues(rows, columnOf(keys.type), valueOf).map((entry) => entry.value);
    let picked = null;
    assert.equal(AllCheckState(picked, all), true);
    picked = TogglePickedList(picked, all[0], false, all);
    assert.equal(AllCheckState(picked, all), null);
    assert.equal(picked.length, all.length - 1);
    picked = TogglePickedList(picked, all[1], false, all);
    assert.equal(AllCheckState(picked, all), false);
    picked = null;
    const state = NewViewState();
    state.picked[keys.type] = picked;
    assert.deepEqual(names(state), rows.map((row) => row.name));
});

test(titles.columnsDropInTheConfiguredOrderUntilTheM, () =>
{
    const dropFor = (available) => DroppedColumns({
        columns: dropCases.columns,
        minimumOf: (column) => column.min,
        available,
        dropOrder: dropCases.dropOrder,
    });
    for (const { available, dropped } of dropCases.cases)
    {
        assert.deepEqual(dropFor(available), dropped);
    }
});
