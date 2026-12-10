# ADR-003: Time model

Status: proposed (owner to accept or change) · Date: 2026-12-10 · Story: MG-F0.2

## Context

- `engine/runtime` is turn-based only: it has `command`, `emit` and `query`, and no `tick`.
- Real-time games cannot run on it: Brick Break needs motion, Block Drop needs gravity and lock delay.
- Time today lives in the browser: 81 `requestAnimationFrame` calls in 41 `src/` files, 151
  `setTimeout` and 3 `setInterval` calls.
- The runtime has no clock reads and one seeded random source (SPEC §9); replays depend on that.
- AshenSpire is turn-based and must not change behaviour (MG-F0.4 replay baseline).

## Options

1. **Fixed-step `tick` in the core runtime.** `tick(state, steps)` advances a whole number of fixed
   steps; timers are `schedule` and `cancel` ops kept in state.
2. **A separate real-time runtime** beside the turn runtime. Two rule engines again.
3. **Variable `dt` in seconds.** Frame-rate dependent, float drift, breaks replay.

## Decision

Option 1. The core runtime gets a fixed-step `tick`. The step length is game config, a whole
number of milliseconds, so state never holds float time. The host owns the wall clock: it
accumulates real time and calls `tick` with the number of whole steps due. Timers live in state as
a queue keyed by step number, so the same inputs give the same state at the same step.

Turn-based games use a `turns` module, extracted from the current turn policy, and never call
`tick`. AshenSpire stays turn-based.

## Consequences

- Determinism test (MG-F3.1): 10,000 ticks with fixed inputs give the same hash every run.
- `requestAnimationFrame` and `setTimeout` move behind the host adapter; rules never read them.
- Animation timing stays presentation: it may use the host clock, but never changes rule state.
- Brick Break (MG-F9) and Block Drop (MG-F10) are built on `tick`; neither gets its own loop.

## Deadline

- `tick`, `schedule`, `cancel` and the `turns` module: MG-M1 exit gate (MG-F3.1).
