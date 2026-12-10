// Pure grid queries: collision, full rows, one cell, and a value count.
import config from './gridConfig.json' with { type: 'json' };
import { CellIndex, IsInside, ShapePositions } from './gridCells.js';

function positionCollides(grid, [cellX, cellY])
{
    const isPastWall = cellX < 0 || cellX >= grid.width;
    const isPastFloor = cellY >= grid.height;

    if (isPastWall || isPastFloor)
    {
        return true;
    }

    const isAboveTop = cellY < 0;

    if (isAboveTop)
    {
        return false;
    }

    return grid.cells[
        CellIndex(
            grid,
            cellX,
            cellY,
        )
    ] !== grid.emptyValue;
}

function rowIsFull(grid, row)
{
    const start = CellIndex(
        grid,
        0,
        row,
    );

    return grid.cells
        .slice(start, start + grid.width)
        .every((value) =>
        {
            return value !== grid.emptyValue;
        });
}

/**
 * True when a shape at a position overlaps a filled cell, a wall or the floor. Cells above the
 * top row are allowed, so a shape can enter from above.
 * @param {{ width: number, height: number, emptyValue: number, cells: number[] }} grid Grid state.
 * @param {{ cells?: number[][], rotations?: number[][][] }} shape Shape data.
 * @param {number} originX Shape origin column.
 * @param {number} originY Shape origin row.
 * @param {number} [rotation] Rotation index.
 * @returns {boolean} Whether the shape collides.
 */
export function Collides(
    grid,
    shape,
    originX,
    originY,
    rotation,
)
{
    const positions = ShapePositions(
        shape,
        originX,
        originY,
        rotation,
    );

    return positions.some((position) =>
    {
        return positionCollides(grid, position);
    });
}

/**
 * The rows with no empty cell, top first.
 * @param {{ width: number, height: number, emptyValue: number, cells: number[] }} grid Grid state.
 * @returns {number[]} Row indexes.
 */
export function FullRows(grid)
{
    return Array.from({ length: grid.height }, (unused, row) =>
    {
        return row;
    }).filter((row) =>
    {
        return rowIsFull(grid, row);
    });
}

/**
 * The value of one cell, or gridConfig.json outsideValue for a cell outside the grid.
 * @param {{ width: number, height: number, cells: number[] }} grid Grid state.
 * @param {number} cellX Column.
 * @param {number} cellY Row.
 * @returns {number|null} The cell value.
 */
export function CellAt(
    grid,
    cellX,
    cellY,
)
{
    if (
        !IsInside(
            grid,
            cellX,
            cellY,
        )
    )
    {
        return config.outsideValue;
    }

    return grid.cells[
        CellIndex(
            grid,
            cellX,
            cellY,
        )
    ];
}

/**
 * How many cells hold a value.
 * @param {{ cells: number[] }} grid Grid state.
 * @param {number} value Cell value to count.
 * @returns {number} The count.
 */
export function CountCells(grid, value)
{
    return grid.cells.filter((cellValue) =>
    {
        return cellValue === value;
    }).length;
}
