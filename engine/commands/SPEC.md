# Command bus (ashen.commands@2)

One bus runs every command a host, Studio or an agent may call.
Settings and messages live in `commandsConfig.json`; the code is `bus.mjs`, `upgrade.js` and `schemaCheck.js`.

## 1. Registry

A registry is `{ format: "ashen.commands@2", defs?, commands }` (schema `engine/contracts/commands.v2.schema.json`).
Each command id maps to:

- `scope`: `game` (runtime), `studio` (editor) or `host` (files, git, deploy, quitting).
- `handler`: the name of the function the host gives the bus.
- `description`: one sentence.
- `params`, `result`: JSON schemas. `{ "$ref": "#/defs/<name>" }` names a shared schema in `defs`.
- `undo`: `snapshot` (the bus keeps the state from before), `inverse` (the handler returns the command that undoes it) or `none`.
- `agentSafe`: whether an agent may run it without confirmation.
- `examples`: `[{ params, result? }]`; every example passes `params`.

An `ashen.commands@1` registry (`{ kind: app | mechanic, handler, description }`) loads through `UpgradeV1`:
`app` becomes `studio`, `mechanic` becomes `game`, `params` is `{ "type": "object" }`, `result` is `{}`,
`undo` is `none`, `agentSafe` is false and `examples` is empty.

## 2. Bus

- `CreateBus({ registry, handlers, state, mode, hashParams, logLimit })`. `mode` is `dev`, `test` or `production`.
- `Register(bus, id, entry)` adds one v2 entry; an unknown handler or a duplicate id throws.
- `Dispatch(bus, id, params, { caller, confirmed })` returns `{ ok, result }` or `{ ok: false, error }`.
  1. An unknown id, params its schema refuses, or an agent caller on a command that is not `agentSafe` without `confirmed`, is refused.
  2. The handler runs as `handler(params, state)` and returns `{ result, state?, inverse? }`; the bus keeps `state` only when the outcome holds it.
  3. In `dev` and `test` a result its schema refuses fails the call and the state is kept.
  4. An `inverse` command that returns no `inverse` fails.
  5. A `snapshot` or `inverse` command goes on the undo stack and clears the redo stack.
- `Undo(bus)` and `Redo(bus)`: `snapshot` restores the state from before or after; `inverse` runs the inverse command, and redo runs the command again.
- `EventLog(bus)` lists `{ id, paramsHash, ok, at }` for every call, refused ones included. `at` is a sequence from 1, never a clock.
  `paramsHash` is the state hash of the params, or `unhashed` when they hold host objects or the bus was made with `hashParams: false`.
  A positive `logLimit` keeps only the newest calls.

## 3. Registries today

- `engine/ui/commands.json`: the game UI commands that UI events name (`tools/ui-validate.mjs`).
- `tools/score-studio/engineCommands.json`: Studio's engine calls. With `commands.contract` `v2`, `engineAdapter.js` runs each one on the bus; `v1` calls the engine directly.
- `tools/score-studio/studio/studioCommands.json`: the commands Studio's menus, buttons and playtest actions run.
