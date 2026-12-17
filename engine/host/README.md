# Headless host

Runs a game with no browser, from a script of steps, on the command bus (`engine/commands`).

```
npm run game -- run <game> <script.json> [--seed N] [--out result.json] [--confirm id]
```

- The script follows `engine/contracts/script.schema.json`: `{ game, seed?, steps }`.
- A step is one of `{ command, params? }`, `{ action }`, `{ tick: N }` or `{ expect: { path, equals } }`.
- `action` steps wait on the input map (MG-F5.1) and fail until it lands.
- `tick` runs the game's `host.headless.tickCommand`; a turn-based game names none.
- `expect` reads a dotted path of the host state and fails the run on a mismatch.
- The result is `{ state, events, hash, failures }`; the first failing step stops the run.
- The exit code is 1 when `failures` is not empty, 0 otherwise.
- Scripts run as an agent caller: a command that is not `agentSafe` needs `--confirm <id>`.

## A game on the host

`games/<id>/game.json` names its headless parts, as paths from the game folder:

```json
"host": {
    "headless": {
        "commands": "host/commands.json",
        "handlers": "../../src/host/headlessCommands.js"
    }
}
```

- `commands` is an `ashen.commands@2` registry of the game's commands.
- `handlers` exports `CreateHostHandlers({ seed })`, which returns `{ handlers, state }`.
- Each handler returns `{ result, state }`; `state` is the JSON the host hashes and checks.

Settings and messages live in `hostConfig.json`; the tests are `tests/headless-host.test.mjs`.
