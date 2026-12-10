// The rows of an open CSV table ({ columns, rows }) as records keyed by the header, so a section
// edits a CSV row the way it edits a JSON list item. Each record is a live view of its row's cells.
const EMPTY_CELL = '';
const recordViews = new WeakMap();

// A key that is no column, such as a symbol the runtime asks for, finds no cell.
function columnIndex(table, key)
{
    return table.columns.indexOf(key);
}

function cellText(value)
{
    return value === undefined || value === null
        ? EMPTY_CELL
        : String(value);
}

function viewHandler(table, cells)
{
    return {
        get: (target, key) =>
        {
            const index = columnIndex(table, key);
            return index < 0
                ? undefined
                : cells[index] ?? EMPTY_CELL;
        },
        set: (target, key, value) =>
        {
            const index = columnIndex(table, key);
            if (index >= 0)
            {
                cells[index] = cellText(value);
            }
            return true;
        },
        deleteProperty: (target, key) =>
        {
            const index = columnIndex(table, key);
            if (index >= 0)
            {
                cells[index] = EMPTY_CELL;
            }
            return true;
        },
        has: (target, key) => columnIndex(table, key) >= 0,
        ownKeys: () => [...table.columns],
        getOwnPropertyDescriptor: (target, key) =>
        {
            const index = columnIndex(table, key);
            return index < 0
                ? undefined
                : {
                    value: cells[index] ?? EMPTY_CELL,
                    writable: true,
                    enumerable: true,
                    configurable: true,
                };
        },
    };
}

/** The live record of one row: reading a column reads its cell, writing one writes the cell. */
export function CsvRecord(table, cells)
{
    const known = recordViews.get(cells);
    if (known)
    {
        return known;
    }
    // A plain target, since an array's fixed `length` key would break the view's key list.
    const view = new Proxy({}, viewHandler(table, cells));
    recordViews.set(cells, view);
    return view;
}

/** The cells of a plain record in the table's column order; a missing key is an empty cell. */
export function CsvCells(table, record)
{
    return table.columns.map((column) => cellText(record?.[column]));
}

/** Writes every column of `record` into the row's cells in place, keeping the row's identity. */
export function WriteCsvRow(
    table,
    cells,
    record,
)
{
    cells.splice(
        0,
        cells.length,
        ...CsvCells(table, record),
    );
}

/** True when the row holds one of the listed values in every column `whereIn` names. */
export function CsvRowMatches(
    table,
    cells,
    whereIn,
)
{
    return Object.entries(whereIn || {}).every(([column, values]) =>
    {
        const index = columnIndex(table, column);
        return values.includes(cells[index] ?? EMPTY_CELL);
    });
}

/** The rows a section group lists: every row, or those `whereIn` keeps, in file order. */
export function CsvGroupRows(table, whereIn)
{
    return table.rows.filter((cells) =>
    {
        return CsvRowMatches(
            table,
            cells,
            whereIn,
        );
    });
}

/** Adds a row after the last row the group lists, so a new school lands beside the schools. */
export function InsertCsvRow(
    table,
    record,
    whereIn,
)
{
    const cells = CsvCells(table, record);
    const groupRows = CsvGroupRows(table, whereIn);
    const lastIndex = table.rows.indexOf(groupRows[groupRows.length - 1]);
    if (lastIndex < 0)
    {
        table.rows.push(cells);
        return cells;
    }
    table.rows.splice(
        lastIndex + 1,
        0,
        cells,
    );
    return cells;
}
