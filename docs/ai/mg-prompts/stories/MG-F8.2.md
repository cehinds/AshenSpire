# MG-F8.2 One registry, discoverable

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Built-in commands `system.listCommands`, `system.describe(id)`, `system.listQueries`, `system.getState(path)`.
- AC2 A generated `docs/reference/COMMANDS.md`, with a CI `--check`.
- AC3 100% test coverage on `bus.mjs`.

Model: Haiku. Sessions: 1–2. Switch: none.

### Steps

1. Register 4 system commands in `engine/commands/systemCommands.js`:
   - `system.listCommands` → `[{ id, scope, description, agentSafe }]`
   - `system.describe { id }` → the full v2 entry
   - `system.listQueries` → every module query with its params
   - `system.getState { path }` → the value at that state path (uses `ReadPath`)
2. Write `tools/commands-doc.mjs`: renders `docs/reference/COMMANDS.md` as one table per scope:
   `| Id | Description | Params | Undo | Agent-safe |`. `--check` fails on drift.
3. Add coverage gating for `engine/commands/` at 100% lines (`node --test --experimental-test-coverage`;
   fail if below).

### Acceptance

```
node --test engine/commands
node tools/commands-doc.mjs --check
```
