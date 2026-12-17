# `turns` module guide

Turn flow for games whose `runtime.time` switch is `turns`, such as AshenSpire.
Such games never call the runtime's `tick`; real-time games use `tick` instead (ADR-003).

Settings:

- `turnPolicy`: the turn policy the game declares; `oneActionFallback` is the one known today.
- `baselineActions`: actions every side can always take, in order of preference.

These defaults are the only source of the game profile's foundation turn policy.
`tools/game-config.mjs` adds them to the fallback descriptor in `engine/kernel/kernel.json`.
Saved profiles carry their own copy, so they load unchanged.
