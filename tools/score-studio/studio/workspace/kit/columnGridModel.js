// The rules of a column grid with no page in them: which rows show, in which order, how wide
// each column is and what the grid remembers. The page part is columnGrid.js.
import config from './columnGrid.json' with { type: 'json' };

const { syntax } = config;
const NONE = 0;
const ONE = 1;
const EMPTY = '';
const ASCENDING = syntax.ascending;
const DESCENDING = syntax.descending;

export const SortDirection = Object.freeze({
    ascending: ASCENDING,
    descending: DESCENDING,
});

/** A cell's values as a list of strings: a single value or several (as in a status column). */
export function ValuesOf(row, column, valueOf)
{
    const raw = valueOf(row, column.key);
    const list = Array.isArray(raw)
        ? raw
        : [raw];
    return list.map((value) => String(value ?? EMPTY));
}

/** The distinct values of a column with how many rows hold each, in A to Z order. */
export function DistinctValues(rows, column, valueOf)
{
    const counts = new Map();
    for (const row of rows)
    {
        for (const value of ValuesOf(row, column, valueOf))
        {
            counts.set(value, (counts.get(value) ?? NONE) + ONE);
        }
    }
    return [...counts.entries()]
        .map(([value, count]) => ({
            value,
            count,
        }))
        .sort((first, second) => first.value.localeCompare(second.value));
}

function passesPicked(row, column, state, valueOf)
{
    const picked = state.picked[column.key];
    if (!picked)
    {
        return true;
    }
    return ValuesOf(row, column, valueOf).some((value) => picked.includes(value));
}

function passesContains(row, column, state, valueOf)
{
    const text = (state.contains[column.key] ?? EMPTY).trim().toLowerCase();
    if (!text)
    {
        return true;
    }
    return ValuesOf(row, column, valueOf).some((value) => value.toLowerCase().includes(text));
}

/** True when the column has a filter set. */
export function IsFiltered(state, key)
{
    const hasPicked = Boolean(state.picked[key]);
    const hasText = Boolean((state.contains[key] ?? EMPTY).trim());
    return hasPicked || hasText;
}

function compareRows(first, second, column, direction, valueOf)
{
    const left = ValuesOf(first, column, valueOf).join(EMPTY);
    const right = ValuesOf(second, column, valueOf).join(EMPTY);
    const order = left.localeCompare(right, undefined, { numeric: true });
    return direction === DESCENDING
        ? -order
        : order;
}

/** The rows that pass every column filter, sorted by the active sort (the input order if none). */
export function ApplyGrid({
    rows,
    columns,
    state,
    valueOf,
})
{
    const kept = rows.filter((row) => columns.every((column) =>
    {
        return passesPicked(row, column, state, valueOf)
            && passesContains(row, column, state, valueOf);
    }));
    const column = columns.find((candidate) => candidate.key === state.sort?.key);
    if (!column)
    {
        return kept;
    }
    return [...kept].sort((first, second) =>
    {
        return compareRows(first, second, column, state.sort.direction, valueOf);
    });
}

/** The sort after a click on a column: a new column starts ascending, the same one flips. */
export function NextSort(current, key)
{
    if (current?.key === key && current.direction === ASCENDING)
    {
        return {
            key,
            direction: DESCENDING,
        };
    }
    return {
        key,
        direction: ASCENDING,
    };
}

/** The picked list after one value is ticked or unticked; null means every value is picked. */
export function TogglePickedList(picked, value, checked, all)
{
    const current = new Set(picked ?? all);
    if (checked)
    {
        current.add(value);
    }
    else
    {
        current.delete(value);
    }
    return current.size === all.length
        ? null
        : [...current];
}

/** The (All) box: true when every value is picked, false when none, null (mixed) between. */
export function AllCheckState(picked, all)
{
    if (!picked || picked.length >= all.length)
    {
        return true;
    }
    return picked.length === NONE
        ? false
        : null;
}

/** A width kept between a column's minimum and the largest allowed. */
export function ClampWidth(width, column, largest)
{
    return Math.min(Math.max(Math.round(width), column.min), largest);
}

/** The columns shown: not hidden by the user, not hidden for a narrow view. */
export function VisibleColumns(columns, hidden, narrowHidden = [])
{
    return columns.filter((column) =>
    {
        return !hidden.includes(column.key) && !narrowHidden.includes(column.key);
    });
}

/**
 * The keys of columns to leave out so the rest fit `available` pixels: the ones named in
 * `dropOrder` go first-to-last until the minimums fit; the others always stay.
 */
export function DroppedColumns({
    columns,
    minimumOf,
    available,
    dropOrder,
})
{
    let total = columns.reduce((sum, column) => sum + minimumOf(column), NONE);
    const dropped = [];
    for (const key of dropOrder)
    {
        const column = columns.find((candidate) => candidate.key === key);
        if (total <= available || !column)
        {
            continue;
        }
        total -= minimumOf(column);
        dropped.push(key);
    }
    return dropped;
}

/** Column keys hidden before the user has chosen. */
export function DefaultHidden(columns)
{
    return columns.filter((column) => column.hidden).map((column) => column.key);
}

/** The widths the grid starts with, by key, from the column defaults. */
export function DefaultWidths(columns)
{
    return Object.fromEntries(columns.map((column) => [column.key, column.width]));
}

/** What a saved grid holds, from raw storage text; anything unreadable gives nothing. */
export function ParseSaved(text)
{
    try
    {
        const saved = JSON.parse(text);
        return saved instanceof Object
            ? saved
            : {};
    }
    catch
    {
        return {};
    }
}

/** The saved widths and hidden columns for one grid id, kept inside one stored object. */
export function ReadSavedGrid(storage, storageKey, gridId)
{
    const all = ParseSaved(storage?.getItem(storageKey) ?? EMPTY);
    return all[gridId] ?? null;
}

export function WriteSavedGrid(storage, storageKey, gridId, saved)
{
    if (!storage)
    {
        return;
    }
    const all = ParseSaved(storage.getItem(storageKey) ?? EMPTY);
    all[gridId] = saved;
    storage.setItem(storageKey, JSON.stringify(all));
}

/** A grid's in-memory view: the sort and each column's filter. */
export function NewViewState()
{
    return {
        sort: null,
        picked: {},
        contains: {},
    };
}
