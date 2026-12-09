# MG-F3.1 Fixed-step tick

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `tick(state, steps)` advances `time.tick`; `dtMs` comes from game settings.
- AC2 Handlers can subscribe with `on: "tick"` and `on: "timer.<id>"`.
- AC3 The same seed and inputs give the same state hash after N ticks.
- AC4 Turn-based games never call `tick`; the `turns` module provides turn flow.

Model: Sonnet. Sessions: 2–3. Switch: `runtime.time` (`turns` | `tick`).

### Goal

`runtime.tick(state, steps)` advances time in fixed steps; timers fire deterministically.

### Design

State: `time: { tick, dtMs }`, and `timers: [{ id, atTick, event, payload }]` kept sorted by `atTick`, then `id`.

```js
/**
 * Advances the game by a number of fixed steps.
 * @param {object} state Runtime state.
 * @param {number} steps How many steps to advance.
 * @returns {{ state: object, events: object[] }} New state and raised events.
 */
function tick(state, steps)
{
    let currentState = state;
    const events = [];

    for (let stepIndex = 0; stepIndex < steps; stepIndex += 1)
    {
        currentState = advanceOneTick(currentState);

        const tickResult = emitInternal(
            currentState,
            'runtime.tick',
            { tick: currentState.time.tick },
        );
        currentState = tickResult.state;
        events.push(...tickResult.events);

        const timerResult = fireDueTimers(currentState);
        currentState = timerResult.state;
        events.push(...timerResult.events);
    }

    return { state: currentState, events };
}
```

- Handlers subscribe with `on: "runtime.tick"` or `on: "timer.<id>"`.
- `schedule` op: `{ id, inTicks, event, payload }` inserts into `timers`. `cancel` removes by id.
- Turn policy from `engine/foundation/foundation.json` moves into a new `engine/modules/turns/`
  (`turnPolicy`, `baselineActions` as settings). Turn games never call `tick`.

### Steps

1. Add `tick` to the runtime API returned by `createRuntime`.
2. Implement `schedule` and `cancel` (replace the stubs from MG-F2.1).
3. Create the `turns` module with the foundation values as defaults.
4. Determinism test: a fixture with 3 timers + a tick handler; run 10,000 ticks; compare the state hash with a stored hash.
5. Update SPEC §3 (entry points) and §9 (determinism).

### Acceptance

```
node --test engine/runtime engine/modules/turns
```

### Traps

- Two timers due on the same tick fire in `id` order. Test it.
- Never read wall-clock time. The host decides how many steps to run.
