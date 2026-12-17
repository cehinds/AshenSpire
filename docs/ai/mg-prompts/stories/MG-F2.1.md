# MG-F2.1 Primitive op set

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Core ops in `engine/runtime/ops.json`: `set, add, sub, mul, clamp, push, insert, remove, move, spawn, destroy, emit, schedule, cancel, random, setScene, pushScene, popScene`.
- AC2 Each op has a schema, is `portable: true`, and has ≥ 3 interpreter cases.
- AC3 No core op names a game concept.

Model: Sonnet for the first 6 ops, Haiku for the rest (same pattern). Sessions: 3–4. Switch: none (additive).

### Goal

18 generic ops that name no game. Each is portable and has ≥ 3 cases.

### Read first

- `engine/runtime/evaluator.mjs` around `const OPS = {` (line ~378): how an op receives `(state, step, api)`
- `engine/runtime/ops.json` (`format`, `ops`, `effectEnvelope`): how an op is declared

### Design

Ops: `set, add, sub, mul, clamp, push, insert, remove, move, spawn, destroy, emit, schedule, cancel,
random, setScene, pushScene, popScene`.

Declaration in a new file `engine/runtime/coreOps.json`:

```json
{
    "add": {
        "params": {
            "path": { "type": "statePath", "required": true },
            "amount": { "type": "value", "required": true }
        },
        "description": "Adds amount to the number at path.",
        "portable": true
    }
}
```

Implementation in `engine/runtime/coreOps.js`, one exported object:

```js
export const CoreOps = {
    add: addOp,
    set: setOp,
    // ...
};

/**
 * Adds a number to the value at a state path.
 * @param {object} state Runtime state.
 * @param {{ path: string, amount: * }} step Op step from a handler.
 * @param {RuntimeApi} api Value resolver and event sink.
 * @returns {object} New state.
 */
function addOp(state, step, api)
{
    const path = api.resolvePath(step.path);
    const current = ReadPath(state, path) ?? 0;
    const amount = api.resolveValue(step.amount);

    return WritePath(
        state,
        path,
        current + amount,
    );
}
```

### Steps

1. Write `coreOps.json` with all 18 declarations.
2. Implement ops in this order (each: impl + 3 cases + commit): `set, add, sub, mul, clamp`;
   `push, insert, remove, move`; `spawn, destroy`; `emit`; `random`; `setScene, pushScene, popScene`;
   `schedule, cancel` (these two wait for MG-F3.1's timer queue; stub them to throw "needs MG-F3.1").
3. Cases go in `engine/runtime/cases/<op>.json`: `{ name, state, step, expect }`.
4. Merge `CoreOps` into the evaluator's op table. If a name collides with a legacy op, **core loses**:
   rename the core op (e.g. `zone.move`), and note it in the SPEC.
5. Guard test: no core op name contains a word from `tools/separation-guard.json` forbidden lists.

### Acceptance

```
node --test engine/runtime
```

### Traps

- `random` must use `state.rng` and return the new state with the advanced seed. Never `Math.random`.
- `move` must not collide with the existing `moveCards`. Check `ops.json` keys first.
