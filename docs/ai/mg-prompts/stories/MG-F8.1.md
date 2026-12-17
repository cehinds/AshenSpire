# MG-F8.1 Schema'd commands (contract v2)

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `ashen.commands@2`: `{ id, scope: game|studio|host, params (JSON schema), result (JSON schema), undo: inverse|snapshot|none, agentSafe, description, examples[] }`.
- AC2 `ashen.commands@1` registries load through an upgrader.
- AC3 Calls are validated against `params`; results are validated in dev/test.

Model: Sonnet. Sessions: 3–4. Switch: `commands.contract` (`v1` | `v2`).

### Goal

One command bus. Every command declares params, result, undo and scope. v1 registries still load.

### Read first

- `engine/contracts/commands.schema.json` (v1: `format`, `commands: { id: { kind, handler, description } }`)
- `engine/ui/commands.json`, `tools/ui-validate.mjs` (the only reader of the schema today)
- Studio registries: `git ls-files tools/score-studio | grep -i "commands.json\|actions.json"`

### Design (decided)

v2 entry:

```json
{
    "grid.place": {
        "scope": "game",
        "handler": "grid.place",
        "description": "Places a shape on the grid.",
        "params": {
            "type": "object",
            "required": ["shape", "x", "y"],
            "properties": {
                "shape": { "$ref": "#/defs/shape" },
                "x": { "type": "integer" },
                "y": { "type": "integer" }
            }
        },
        "result": { "type": "object" },
        "undo": "snapshot",
        "agentSafe": true,
        "examples": [
            { "params": { "shape": "T", "x": 4, "y": 0 } }
        ]
    }
}
```

- `scope`: `game` (runtime), `studio` (editor), `host` (files, git, deploy).
- `undo`: `inverse` (handler gives an inverse command), `snapshot` (bus stores prior state), `none`.

Bus (`engine/commands/bus.mjs`):

```js
/**
 * Runs one registered command and records it.
 * @param {CommandBus} bus The bus.
 * @param {string} commandId Registered id.
 * @param {object} params Command params.
 * @returns {{ ok: boolean, result?: object, error?: string }} Outcome.
 */
export function Dispatch(bus, commandId, params)
{
    const definition = bus.registry.get(commandId);

    if (!definition)
    {
        return failure(`Unknown command ${commandId}`);
    }

    const paramErrors = validateAgainstSchema(
        definition.params,
        params,
    );

    if (paramErrors.length > 0)
    {
        return failure(paramErrors.join('; '));
    }

    const confirmationError = checkConfirmation(
        bus,
        definition,
    );

    if (confirmationError)
    {
        return failure(confirmationError);
    }

    const undoRecord = captureUndo(
        bus,
        definition,
        params,
    );
    const result = bus.handlers[definition.handler](params);

    recordEvent(
        bus,
        commandId,
        params,
        result,
    );
    pushUndo(
        bus,
        undoRecord,
    );

    return { ok: true, result };
}
```

### Steps

1. Write the v2 schema next to v1 (`commands.v2.schema.json`). Write `upgradeV1(registry)`: copies `kind`
   to `scope` (`app` → `studio`, `mechanic` → `game`), sets `params: { type: "object" }`, `undo: "none"`,
   `agentSafe: false`.
2. Write `bus.mjs`: `CreateBus`, `Register`, `Dispatch`, `Undo`, `Redo`, `EventLog`. Use a small JSON-schema
   validator. Check `package.json`/`tools/code-quality` for one already in the repo before writing one.
3. Tests: unknown id, bad params, undo snapshot, undo inverse, event log entry shape `{ id, paramsHash, ok, at: tick }`.
4. Behind `commands.contract`, make Studio's `engineAdapter.js` dispatch through the bus.
   With `v1`, nothing changes.
5. Port registries one file per commit: `engine/ui/commands.json`, then each Studio registry.

### Acceptance

```
node --test engine/commands
npm run validate:ui
npm run test:studio:workflows
```

### Traps

- `at` in the event log is the tick or a sequence number, never `Date.now()`.
