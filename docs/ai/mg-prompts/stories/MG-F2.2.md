# MG-F2.2 Module-declared ops

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `module.json` can declare `ops` (name, params schema, steps written in core ops, or `legacy` binding).
- AC2 The 49 current ops move to their owning modules (`cards`, `statuses`, `resources`, `stances`, `posture`, `rewards`, …), with names unchanged for compatibility.
- AC3 Loading a game loads only the ops of its declared modules.

Model: Haiku (mechanical, 49 ops). Sessions: 4–6 (about 10 ops per session). Switch: `runtime.ops.<module>`.

### Goal

Each of the 49 ops in `engine/runtime/ops.json` moves to the module that owns it. The core keeps only `coreOps.json`.

### Design

- `module.json` gets `"ops": "ops.json"`. The module's `ops.json` uses the same shape as today's ops.
- The loader builds the op table from the loaded game's modules only.
- Op names don't change.

Ownership table: write `engine/runtime/opOwners.json` first and review it before moving anything:

```json
{
    "addFlask": "flasks",
    "addCinders": "resources",
    "draw": "zones",
    "discard": "zones",
    "damage": "combat-stats",
    "applyStatus": "statuses"
}
```

For an op whose module doesn't exist yet, create the module folder with `module.json`, `ops.json` and `guide.md` only.

### Steps

1. Write `opOwners.json` for all 49 ops. Commit. Stop and ask the owner in `NOW.md` if more than 5 are unclear.
2. Change the loader (`loadOps` in `interpreter.mjs`) to collect ops from modules. Behind the
   `runtime.ops.<module>` switch: `legacy` reads from `ops.json`, `module` reads from the module.
3. Move ops 10 at a time. For each op: copy its JSON to the module, flip that module's switch in `dev`,
   and run the cases. Remove it from `ops.json` only in the cleanup slice after the switch flips in `release`.
4. Ratchet test: the count of ops with `"reference": "legacy"` never goes up.

### Acceptance

```
node --test engine/runtime tests/mechanics-runtime.test.mjs tests/mg-parity.test.mjs
```
