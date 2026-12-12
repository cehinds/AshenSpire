# `transform` module guide

Where an entity is and how it moves, for action games such as a brick breaker.
It names no game. `physics-lite` moves the bodies; this module only holds and edits them.

## State

- Component `transform`: `{ x, y, rotation }`.
  `x`, `y` are the top-left corner in whole world units; `y` grows down.
  `rotation` is whole degrees, clockwise.
- Component `body`: `{ vx, vy, width, height }`.
  Velocity is whole world units per second; size is whole world units.
- Defaults are in `components.schema.json` (all 0).
- How many units make a pixel is a `physics-lite` setting (`unitsPerPixel`).
  Whole units keep every machine on the same result.

## Ops

Each op takes `(state, params)` and returns a new state; the input is never changed.
A param left out keeps its value. An unknown entity, or one without the component, is an error.

- `transform.place { entity, x?, y?, rotation? }` sets the transform.
- `transform.setVelocity { entity, vx?, vy? }` sets the body velocity.

## Queries

- `transform.box { entity }`: `{ x, y, width, height }`, the entity's axis-aligned box.

Names, the component path, the fields each op copies and error text are in `transformConfig.json`.
`transformEntities.js` holds the component reads and writes `physics-lite` shares.

## Formation and combat rows as configuration

AshenSpire places combatants on a formation: lanes A..F by rows (player 1, enemy front 3,
enemy back 4, extra 5; `engine/modules/formation/guide.md`). Either module can describe it.
This is the design; the port happens in MG-F12.

- **As a grid** (`engine/modules/grid`): a grid `lanes` wide and `rows` high.
  Each combatant gets a `cell { x: lane, y: row }`; lane A is `x = 0`.
  A row's capacity is the grid width; the extra row's `capacityPerLane` is one cell per lane.
  Occupancy is `grid.at`; a free cell is `emptyValue`.
- **As transforms**: each combatant gets a `transform` at its anchor point and a `body` sized to its box.
  Anchors come from a table in config (row and lane to `x`, `y`), so the perspective layout is data.
  `physics.overlaps` checks that two combatants' boxes do not overlap.
- Pick the grid for rules (who stands where, who can be targeted) and transforms for the view.
  A game can use both: the cell is the truth, the transform is drawn from it.

## Tests

`node --test "engine/modules/transform/*.test.mjs"` runs `cases.json`.
