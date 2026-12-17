# MG-F0.5 Switch infrastructure

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `engine/contracts/switches.schema.json` defines switch keys and allowed values; unknown keys or values fail at load.
- AC2 `games/<id>/switches.json` + `switches.<env>.json` merge with the same rule as `tools/score-studio/appsettings*.json` (objects key by key, arrays replaced).
- AC3 Studio gets an `implementations` block in `appsettings*.json`; its Debug menu lists every active switch and its value.
- AC4 `tools/score-studio/engineAdapter.js` is the one place Studio calls the engine; it routes by switch.
- AC5 The parity runner (MG-F0.4) takes `--switch key=value` and compares both paths' state hashes.
- AC6 A test proves flipping any switch to its legacy value restores today's behavior.

Model: Sonnet. Sessions: 3–4. Switch: creates the system.

### Goal

Per-module config switches with per-environment defaults, visible in Studio, used by the parity runner.

### Read first

- `tools/score-studio/appsettings.json` and `appsettings.dev.json` (merge rule in `$note`)
- Find the code that merges them: `git grep -n "appsettings" tools/score-studio | head`

### Design (decided)

```
engine/contracts/switches.schema.json
engine/core/switches/switches.js        LoadSwitches(gameId, environment) → frozen object
engine/core/switches/switchKeys.json    every allowed key + allowed values + legacy value
games/ashenspire/switches.json          defaults
games/ashenspire/switches.<env>.json    overrides (local, dev, test, release, main)
tools/score-studio/engineAdapter.js     the only Studio → engine call site
```

`switchKeys.json` entry:

```json
{
    "runtime.state": {
        "values": ["v1", "v2"],
        "legacy": "v1",
        "story": "MG-F1.1"
    }
}
```

`switches.js`:

```js
/**
 * Loads the switches for one game and environment.
 * @param {string} gameId Game folder name under games/.
 * @param {string} environment local | dev | test | release | main.
 * @returns {Readonly<Record<string, string>>} Switch values.
 */
export function LoadSwitches(gameId, environment)
{
    const base = readJson(`games/${gameId}/switches.json`);
    const override = readJsonIfExists(`games/${gameId}/switches.${environment}.json`);
    const merged = mergeSettings(
        base,
        override,
    );

    validateSwitches(merged);

    return Object.freeze(merged);
}
```

- Reuse the same `mergeSettings` as Studio appsettings (move it to `engine/core/settings/merge.js`
  if it isn't shared yet).
- `validateSwitches`: unknown key → throw; value not in `values` → throw.
- `engineAdapter.js`: export one function per engine call Studio makes today. Each one calls
  today's code. No behavior change in this story.

### Steps

1. Write the schema, `switchKeys.json` (start with the keys in the epic's rollout table, all at legacy),
   the loader and its test.
2. Add `implementations` to Studio `appsettings.json` (all legacy). Add a Debug-menu section that lists
   every switch and value (find the Debug menu via `config/debug.json`).
3. Create `engineAdapter.js`. Find Studio's direct engine/runtime imports
   (`git grep -n "engine/\|src/engine" tools/score-studio`), route each through the adapter, one file
   per commit.
4. Add `--switch key=value` (repeatable) to the parity runner from MG-F0.4.
5. Add a test: for every key, the legacy value gives today's parity hashes.

### Acceptance commands

```
node --test engine/core/switches tests/mg-parity.test.mjs
npm run test:studio:workflows
```

### Traps

- Don't read `process.env` in rules code. The host passes the environment name to `LoadSwitches`.
