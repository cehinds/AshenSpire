# `physics-lite` module guide

Moves every entity with a `transform` and a `body` each tick, inside walls, and tests box overlaps.
It needs the `transform` module and names no game.

## State

- Global `physics`: `{ unitsPerPixel, bounds, edge }`.
- `PhysicsLiteModule.Install(state, settings)` puts it at `globals.physics`.
- Settings (`settings.schema.json`, `defaults.json`):
  - `unitsPerPixel`: world units in one pixel. Positions and velocities are whole units.
  - `bounds`: `{ left, top, right, bottom }` in pixels, or `null` for no walls.
    Install stores them in world units.
  - `edge`: `bounce` or `stop`.
- The default global (`components.schema.json`) has no walls and one unit per pixel.

## Step

Each step of `dtMs` milliseconds, for each axis of each body:

1. Move `velocity * dtMs / 1000` units, cut toward zero.
2. Past a wall, the body is held at the wall.
3. If it was moving into that wall, its velocity on that axis takes the edge factor:
   `bounce` flips it, `stop` sets it to 0 (`physicsConfig.json` `edgeRules`).

A body's right wall is `right - width`, so the whole box stays inside.
Landing exactly on a wall is not a hit. `rotation` never changes.

## Ops

- `physics.step { dtMs? }` takes one step; without `dtMs` it reads `time.dtMs` from the state.

## Tick

`PhysicsLiteModule.On.tick` is the handler for the clock's `tick` key
(`engine/runtime/clock.js`, `timeConfig.json` `handlerKeys`). It takes one step of `time.dtMs`.
A host on `runtime.time: tick` calls it once per step.

## Queries

- `physics.overlaps { a, b }`: true when the boxes of entities `a` and `b` overlap.
  Boxes that only touch, on an edge or a corner, do not overlap.

`BoxesOverlap(boxA, boxB)` in `physicsWorld.js` is the same test on plain boxes.
Names, the state path, edge rules and error text are in `physicsConfig.json`.

## Tests

`node --test "engine/modules/physics-lite/*.test.mjs"` runs `cases.json`,
drives the tick handler through the real clock, and pins a 1000-tick run.
