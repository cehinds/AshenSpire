// Pure grid ops: each takes a grid and returns a new one; the input is never changed.
import config from './gridConfig.json' with { type: 'json' };
import { CellIndex, GridError, IsInside, ShapePositions } from './gridCells.js';

const MESSAGES = config.messages;

function isPlaceable(
    grid,
    cellX,
    cellY,
)
{
    const isAboveTop = cellY < 0;

    return IsInside(
        grid,
        cellX,
        isAboveTop
            ? 0
            : cellY,
    );
}

function checkCell(
    grid,
    [cellX, cellY],
    isAllowed,
)
{
    if (
        isAllowed(
            grid,
            cellX,
            cellY,
        )
    )
    {
        return;
    }

    throw GridError(MESSAGES.outside, {
        x: cellX,
        y: cellY,
        width: grid.width,
        height: grid.height,
    });
}

function checkRow(grid, row)
{
    const isRow = Number.isInteger(row) && row >= 0 && row < grid.height;

    if (isRow)
    {
        return;
    }

    throw GridError(MESSAGES.badRow, {
        row,
        height: grid.height,
    });
}

function emptyRows(grid, rowCount)
{
    return Array(rowCount * grid.width).fill(grid.emptyValue);
}

/**
 * A new empty grid.
 * @param {{ width: number, height: number, emptyValue: number }} settings Grid settings
 *     (engine/modules/grid/defaults.json).
 * @returns {{ width: number, height: number, emptyValue: number, cells: number[] }} Grid state.
 */
export function CreateGrid(settings)
{
    const isSized = Number.isInteger(settings.width)
        && Number.isInteger(settings.height)
        && settings.width >= 1
        && settings.height >= 1;

    if (!isSized)
    {
        throw GridError(MESSAGES.badSize, {
            width: settings.width,
            height: settings.height,
        });
    }

    const cellCount = settings.width * settings.height;

    return {
        width: settings.width,
        height: settings.height,
        emptyValue: settings.emptyValue,
        cells: Array(cellCount).fill(settings.emptyValue),
    };
}

/**
 * Writes a value into every cell a shape covers. Cells above the top row are dropped; a cell
 * past a wall or the floor is an error. Filled cells are overwritten, so check Collides first.
 * @param {object} grid Grid state.
 * @param {{ shape: object, x: number, y: number, value: number, rotation?: number }} params
 *     Shape data, origin, value to write and rotation index.
 * @returns {object} New grid state.
 */
export function PlaceShape(grid, params)
{
    const positions = ShapePositions(
        params.shape,
        params.x,
        params.y,
        params.rotation,
    );
    positions.forEach((position) =>
    {
        checkCell(
            grid,
            position,
            isPlaceable,
        );
    });

    const inGrid = positions.filter(([, cellY]) =>
    {
        return cellY >= 0;
    });
    const cells = [...grid.cells];

    inGrid.forEach(([cellX, cellY]) =>
    {
        cells[
            CellIndex(
                grid,
                cellX,
                cellY,
            )
        ] = params.value;
    });

    return {
        ...grid,
        cells,
    };
}

/**
 * Empties one cell.
 * @param {object} grid Grid state.
 * @param {{ x: number, y: number }} params Column and row.
 * @returns {object} New grid state.
 */
export function ClearCell(grid, params)
{
    checkCell(
        grid,
        [params.x, params.y],
        IsInside,
    );

    const cells = [...grid.cells];

    cells[
        CellIndex(
            grid,
            params.x,
            params.y,
        )
    ] = grid.emptyValue;

    return {
        ...grid,
        cells,
    };
}

/**
 * Removes rows and drops every row above them down to close the gaps; empty rows fill the top.
 * @param {object} grid Grid state.
 * @param {{ rows: number[] }} params Row indexes to remove, in any order; repeats count once.
 * @returns {object} New grid state.
 */
export function ClearRows(grid, params)
{
    params.rows.forEach((row) =>
    {
        checkRow(grid, row);
    });

    const removed = new Set(params.rows);
    const kept = Array.from({ length: grid.height }, (unused, row) =>
    {
        return row;
    }).filter((row) =>
    {
        return !removed.has(row);
    });
    const keptCells = kept.flatMap((row) =>
    {
        const start = CellIndex(
            grid,
            0,
            row,
        );

        return grid.cells.slice(start, start + grid.width);
    });

    return {
        ...grid,
        cells: [...emptyRows(grid, removed.size), ...keptCells],
    };
}

/**
 * Moves every row down; rows pushed past the floor are lost and empty rows fill the top.
 * @param {object} grid Grid state.
 * @param {{ rows: number }} params How many rows to move down.
 * @returns {object} New grid state.
 */
export function ShiftDown(grid, params)
{
    const isCount = Number.isInteger(params.rows) && params.rows >= 0;

    if (!isCount)
    {
        throw GridError(MESSAGES.badCount, {
            value: params.rows,
        });
    }

    const moved = Math.min(params.rows, grid.height);
    const keptCells = grid.cells.slice(0, (grid.height - moved) * grid.width);

    return {
        ...grid,
        cells: [...emptyRows(grid, moved), ...keptCells],
    };
}
