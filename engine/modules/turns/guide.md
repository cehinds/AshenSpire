# `turns` module guide

Turn flow for games whose `runtime.time` switch is `turns`, such as AshenSpire.
Such games never call the runtime's `tick`; real-time games use `tick` instead (ADR-003).

Settings:

- `turnPolicy`: the turn policy the game declares; `oneActionFallback` is the one known today.
- `baselineActions`: actions every side can always take, in order of preference.

The defaults are the turn policy that `engine/foundation/foundation.json` held.
The foundation keeps its copy for one release, so saved game profiles still load.
`tests/turns-module.test.mjs` holds the two copies equal until the foundation copy goes.
