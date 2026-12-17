# `grid` module guide

A grid of integer cells with occupancy and row queries, for puzzle and tactics games.
It names no game and reads its shapes from data.

## State

- Global `grid`: `{ width, height, emptyValue, cells }`.
- `cells` is row-major: the cell at column `x`, row `y` is `cells[y * width + x]`.
- Row 0 is the top; `y` grows down.
- A cell holding `emptyValue` is empty; any other value is filled.
- Component `cell`: `{ x, y }`, the cell an entity stands on.
- Defaults are in `components.schema.json`; the default grid is an empty 0x0 grid.
- `GridModule.Install(state, settings)` puts a sized grid at `globals.grid`.
- Settings (`settings.schema.json`, `defaults.json`): `width`, `height`, `emptyValue`.

## Shapes

A shape is data: `{ cells: [[x, y], ...] }` for one rotation, or `{ rotations: [[[x, y], ...], ...] }`.
Offsets are from the shape origin. A `rotation` index picks one entry and wraps both ways.

## Ops

Each op takes `(state, params)` and returns a new state; the input is never changed.

- `grid.place { shape, x, y, value, rotation? }` writes `value` under the shape.
  Cells above the top are dropped; a cell past a wall or the floor is an error.
  It overwrites filled cells, so check `grid.collides` first.
- `grid.clearCell { x, y }` empties one cell.
- `grid.clearRows { rows }` removes the rows and drops everything above them; empty rows fill the top.
- `grid.shiftDown { rows }` moves every row down; rows past the floor are lost.

## Queries

- `grid.collides { shape, x, y, rotation? }`: true past a wall or the floor, or over a filled cell.
  Cells above the top never collide, so a shape can enter from above.
- `grid.fullRows {}`: rows with no empty cell, top first.
- `grid.at { x, y }`: the cell value, or `null` outside the grid.
- `grid.count { value }`: how many cells hold `value`.

Names, the state path and error text are in `gridConfig.json`.
The pure functions (`gridOps.js`, `gridQueries.js`) take and return the grid itself.

## Tests

`node --test "engine/modules/grid/*.test.mjs"` runs `cases.json`.
