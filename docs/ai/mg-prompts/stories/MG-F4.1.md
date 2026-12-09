# MG-F4.1 Grid module

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 The `grid` module declares the `grid` global (w, h, cells) and the `cell` component.
- AC2 Ops: `grid.place`, `grid.clearCell`, `grid.clearRows`, `grid.shiftDown`. Queries: `grid.collides(shape, x, y)`, `grid.fullRows()`, `grid.at(x, y)`, `grid.count(value)`.
- AC3 Shapes are data (cell offsets plus rotations).
- AC4 ≥ 20 cases, including wall and floor collision, rotation at the edges, and multi-line clears.

Model: Haiku (fully specified). Sessions: 2–3. Switch: none (additive).

### Design

```
engine/modules/grid/
    module.json             { id: "grid", requires: [], globals: ["grid"] }
    settings.schema.json    width, height, emptyValue
    defaults.json           { "width": 10, "height": 20, "emptyValue": 0 }
    grid.js                 GridModule object (interface)
    gridQueries.js          Collides, FullRows, CellAt
    gridOps.js              place, clearRows, shiftDown
    cases.json
    grid.test.mjs
    guide.md
```

State: `globals.grid = { width, height, emptyValue, cells: number[] }` (row-major; index = y * width + x).
A shape is data: `{ cells: [[x, y], ...] }` (offsets from the shape origin).

```js
/**
 * True when a shape at a position overlaps a filled cell or leaves the grid.
 * @param {{ width: number, height: number, emptyValue: number, cells: number[] }} grid Grid state.
 * @param {{ cells: number[][] }} shape Cell offsets.
 * @param {number} originX Shape origin column.
 * @param {number} originY Shape origin row.
 * @returns {boolean} Whether the shape collides.
 */
export function Collides(grid, shape, originX, originY)
{
    for (const [offsetX, offsetY] of shape.cells)
    {
        const cellX = originX + offsetX;
        const cellY = originY + offsetY;
        const isOutside = cellX < 0 || cellX >= grid.width || cellY >= grid.height;

        if (isOutside)
        {
            return true;
        }

        const isAboveTop = cellY < 0;

        if (isAboveTop)
        {
            continue;
        }

        const cellIndex = cellY * grid.width + cellX;

        if (grid.cells[cellIndex] !== grid.emptyValue)
        {
            return true;
        }
    }

    return false;
}
```

Ops: `grid.place { shape, x, y, value }`, `grid.clearCell { x, y }`, `grid.clearRows { rows }` (removes rows, shifts
everything above down), `grid.shiftDown`. Queries: `grid.collides`, `grid.fullRows`, `grid.at`, `grid.count { value }`.

### Cases (≥ 20)

Walls left/right, floor, overlap, above-top allowed, place then collide, clear 1/2/4 rows,
clear non-adjacent rows, full-row detection with gaps, 1×1 and 4×4 shapes.

### Acceptance

```
node --test engine/modules/grid
```
