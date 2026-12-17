# MG-F4.2 Transform and physics-lite modules

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `transform` (x, y, rot) and `body` (vx, vy, w, h) components; an AABB overlap query; a `physics-lite` step on tick.
- AC2 Map formation and combat rows can be described as grid or transform configuration (designed; port happens in F12).

Model: Haiku. Sessions: 2. Switch: none (additive).

### Design

- `transform` component: `{ x, y, rotation }`. `body` component: `{ vx, vy, width, height }`.
- `physics-lite` module: on `runtime.tick`, for every entity with `transform` + `body`:
  `x += vx * dtSeconds`, `y += vy * dtSeconds`. Bounds from settings: on hitting a bound, flip the velocity
  (`bounce`) or clamp (`stop`), per settings.
- Query `physics.overlaps { a, b }`: AABB test.

```js
/**
 * True when two axis-aligned boxes overlap.
 * @param {{ x: number, y: number, width: number, height: number }} boxA First box.
 * @param {{ x: number, y: number, width: number, height: number }} boxB Second box.
 * @returns {boolean} Whether they overlap.
 */
export function BoxesOverlap(boxA, boxB)
{
    const overlapX = boxA.x < boxB.x + boxB.width && boxB.x < boxA.x + boxA.width;
    const overlapY = boxA.y < boxB.y + boxB.height && boxB.y < boxA.y + boxA.height;

    return overlapX && overlapY;
}
```

Use integer or fixed-point numbers (settings `unitsPerPixel`) so results are identical on every machine.

### Cases

Move 1 tick, bounce at each wall, stop at each wall, overlap edge-touch = false, overlap corner = true.

### Acceptance

```
node --test engine/modules/transform engine/modules/physics-lite
```
