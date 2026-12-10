// Cell indexing, shape rotations and error text shared by the grid queries and ops.
import config from './gridConfig.json' with { type: 'json' };

const TOKENS = config.tokens;

/**
 * The error text of a gridConfig.json message with its tokens filled.
 * @param {string} template A gridConfig.json messages entry.
 * @param {object} values Token key (gridConfig.json tokens) to value.
 * @returns {Error} The error to throw.
 */
export function GridError(template, values)
{
    const text = Object.entries(values).reduce((filled, [tokenKey, value]) =>
    {
        return filled.replaceAll(TOKENS[tokenKey], String(value));
    }, template);

    return new Error(text);
}

/**
 * Whether a column and row lie inside the grid.
 * @param {{ width: number, height: number }} grid Grid state.
 * @param {number} cellX Column.
 * @param {number} cellY Row; row 0 is the top.
 * @returns {boolean} True inside the grid.
 */
export function IsInside(
    grid,
    cellX,
    cellY,
)
{
    return cellX >= 0
        && cellX < grid.width
        && cellY >= 0
        && cellY < grid.height;
}

/**
 * The index of a cell in the row-major cells list.
 * @param {{ width: number }} grid Grid state.
 * @param {number} cellX Column.
 * @param {number} cellY Row.
 * @returns {number} Index into grid.cells.
 */
export function CellIndex(
    grid,
    cellX,
    cellY,
)
{
    return cellY * grid.width + cellX;
}

/**
 * The cell offsets of a shape in one rotation. A shape with `cells` has one rotation; a shape
 * with `rotations` picks one by index, wrapping in both directions.
 * @param {{ cells?: number[][], rotations?: number[][][] }} shape Shape data.
 * @param {number} [rotation] Rotation index.
 * @returns {number[][]} Offsets [x, y] from the shape origin.
 */
export function ShapeCells(shape, rotation = 0)
{
    const rotations = shape.rotations ?? [shape.cells].filter(Boolean);

    if (rotations.length === 0)
    {
        throw GridError(config.messages.badShape, {});
    }

    const wrapped = ((rotation % rotations.length) + rotations.length) % rotations.length;

    return rotations[wrapped];
}

/**
 * The grid cells a shape covers at a position.
 * @param {{ cells?: number[][], rotations?: number[][][] }} shape Shape data.
 * @param {number} originX Shape origin column.
 * @param {number} originY Shape origin row.
 * @param {number} [rotation] Rotation index.
 * @returns {number[][]} Grid positions [x, y].
 */
export function ShapePositions(
    shape,
    originX,
    originY,
    rotation,
)
{
    return ShapeCells(shape, rotation).map(([offsetX, offsetY]) =>
    {
        return [originX + offsetX, originY + offsetY];
    });
}
