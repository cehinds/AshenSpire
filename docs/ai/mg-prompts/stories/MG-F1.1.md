# MG-F1.1 Generic state shape

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `engine/contracts/runtime-state.schema.json` defines `{ version: 2, entities: {id: {components: {}}}, globals: {}, scene: {id, stack}, time: {tick, dtMs}, rng: {seed, cursor}, mechanics: {} }`.
- AC2 Component shapes are declared by modules (`module.json` → `components`), not by the engine.
- AC3 Every runtime call validates state in dev/test mode and skips validation in production builds.

Model: **Sonnet** (schema design reviewed by Opus once). Sessions: 4–6. Switch: `runtime.state` (`v1` | `v2`).

### Goal

Runtime state v2: entities with components, plus globals, scene, time, rng and mechanics.
The game still runs on v1 (switch default). v2 is exercised by tests.

### Read first

- `engine/runtime/SPEC.md` §1–§3
- `engine/runtime/evaluator.mjs` lines 1–80 (`createState`, `nextRandom`, `createRuntime`) and
  the object `createRuntime` (line 73) returns: `calculate`, `command`, `emit`, `query`
- `engine/runtime/interpreter.mjs` (wrapper: `createRuntime`, `loadOps`, `loadMechanics`, `runCases`)

### Design (decided)

```json
{
    "version": 2,
    "entities": {
        "player": {
            "tags": ["player"],
            "components": {
                "combat": { "hp": 40, "maxHp": 40, "block": 0 },
                "statuses": { "poison": 2 }
            }
        }
    },
    "globals": {},
    "scene": { "id": "title", "stack": [] },
    "time": { "tick": 0, "dtMs": 16 },
    "rng": { "seed": 1, "cursor": 0 },
    "mechanics": {}
}
```

- Components are declared by modules (MG-F1.2 adds `combat` and `zones`). The engine knows no component names.
- Paths in values read through components: `$entity.self.combat.hp`.
- v1 paths (`$entity.self.hp`) keep working through an alias table, which MG-F1.2 fills from the modules.

New files:

```
engine/contracts/runtime-state.schema.json
engine/runtime/stateV2.js        CreateStateV2(partial, componentDefaults) → state
engine/runtime/statePaths.js     ReadPath(state, path), WritePath(state, path, value) → new state
engine/runtime/stateHash.js      HashState(state) → sha256 of canonical JSON
```

`statePaths.js` core:

```js
/**
 * Returns a copy of state with one value replaced at a dotted path.
 * @param {object} state Runtime state (not mutated).
 * @param {string} path Dotted path, e.g. "entities.player.components.combat.hp".
 * @param {*} value New value.
 * @returns {object} New state.
 */
export function WritePath(state, path, value)
{
    const keys = path.split('.');
    const nextState = copyContainer(state);
    let cursor = nextState;

    for (const key of keys.slice(0, -1))
    {
        cursor[key] = copyContainer(cursor[key]);
        cursor = cursor[key];
    }

    cursor[keys.at(-1)] = value;

    return nextState;
}

/**
 * Returns a shallow copy that keeps arrays as arrays.
 * @param {object|Array|undefined} container Object or array on the path.
 * @returns {object|Array} The copy.
 */
function copyContainer(container)
{
    return Array.isArray(container)
        ? [...container]
        : { ...container };
}
```

(The function copies only the objects and arrays along the path. The input is never mutated.)

### Steps

1. Write the schema. Validate it against the example above in a test.
2. Write `statePaths.js` + tests: read missing path → `undefined`; write never mutates the input
   (check with `Object.freeze` deep-frozen input); untouched branches stay the same objects (`===`);
   writing `globals.zones.hand.0` keeps `hand` an array.
3. Write `stateHash.js` (canonical JSON: sorted keys, no whitespace) + tests: key order doesn't
   change the hash.
4. Write `stateV2.js`: fills missing top-level fields; fills component defaults passed in.
5. In `evaluator.mjs`, read the switch: `createRuntime({ ..., stateVersion })`. With `v1` (default)
   nothing changes. With `v2`, `start(state)` calls `CreateStateV2`.
   Keep the v1 code path untouched.
6. AC3: validate state against the schema on every runtime call when the environment is `local`, `dev`
   or `test`; skip it in `release` and `main`. The host passes the environment in. Test both.
7. Rewrite `SPEC.md` §1 with both shapes: v2 as the target, v1 marked "legacy, removed after MG-F12".

### Acceptance commands

```
node --test engine/runtime tests/mechanics-runtime.test.mjs tests/mg-parity.test.mjs
```

### Traps

- `structuredClone` on every call (today's `createState`) is slow for big states. v2 uses path copies;
  don't add a deep clone.
- Don't rename v1 fields. MG-F1.2 maps them.
