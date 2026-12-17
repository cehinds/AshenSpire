# MG-F0.3 Rules-purity lint

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 A lint rule fails on `Math.random`, `Date.now`, `performance.now`, `localStorage` and `sessionStorage` in `engine/` and in any file under a separation scope, except files listed as adapters.
- AC2 It starts as a ratchet baseline for `src/`; `engine/` starts at 0.
- AC3 The three rule-path `Math.random` sites are fixed: `src/engine/attributeTriggers.js:259`, `src/model/rewardRules.js:51`, `src/model/state.js:199`.

Model: Haiku. Sessions: 1–2. Switch: none.

### Goal

A ratchet tool that counts `Math.random`, `Date.now`, `performance.now`, `localStorage` and
`sessionStorage` in rules code. Fix the 3 known random sites.

### Design

Copy the structure of `tools/separation-guard.mjs` (config JSON + `--check` / `--write` + baseline file).

```
tools/rules-purity.mjs
tools/rules-purity.json           scopes, forbidden patterns, adapter allowlist
tests/fixtures/rules-purity-baseline.json
tests/rules-purity.test.mjs
```

`rules-purity.json`:

```json
{
    "scopes": [
        { "id": "engine", "roots": ["engine"], "start": "zero" },
        { "id": "src-engine", "roots": ["src/engine"], "start": "baseline" },
        { "id": "src-model", "roots": ["src/model"], "start": "baseline" }
    ],
    "patterns": [
        "Math.random",
        "Date.now",
        "performance.now",
        "localStorage",
        "sessionStorage"
    ],
    "adapters": [
        "engine/host/web/storage.mjs",
        "engine/host/web/clock.mjs"
    ]
}
```

### Steps

1. Write the tool and its test (fixture folder with a clean file and a dirty file).
2. Fix the 3 sites:
   - `src/engine/attributeTriggers.js:259`: use the run's seeded rng (find how nearby code gets `rng`).
   - `src/model/rewardRules.js:51`: it already takes `rng` and falls back to `Math.random`. Make `rng`
     required; callers pass the run rng.
   - `src/model/state.js:199`: the instance id falls back to `Math.random`. Make `idGen` required where
     callers have state; otherwise use a counter in state (`state.nextInstanceId`).
   Check each change with the parity test from MG-F0.4.
3. Run `--write` once to record the baseline. Add the `--check` step to `npm test`.

### Acceptance commands

```
node tools/rules-purity.mjs --check
node --test tests/rules-purity.test.mjs tests/mg-parity.test.mjs
```
