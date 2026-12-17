# MG-F1.2 v1 compatibility through modules

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 The `combat-stats` module declares `hp/maxHp/block/poise/poiseMax/sp/mp/statuses`; the `zones` module declares `draw/hand/discard/exhaust`.
- AC2 A v1→v2 state adapter passes every existing case in `engine/mechanics/**/cases.json`.
- AC3 `tests/mechanics-runtime.test.mjs` is green with no case edits.

Model: Haiku (design decided). Sessions: 2–3. Switch: `runtime.state`.

### Goal

Two modules declare today's card-fighter shape as components. An adapter converts v1 ⇄ v2.
All existing mechanic cases pass on v2.

### Design

```
engine/modules/combat-stats/
    module.json           { id: "combat-stats", components: ["combat", "statuses"] }
    components.schema.json
    defaults.json         { "combat": { "hp": 0, "maxHp": 0, "block": 0, "poise": 0, "sp": 0, "mp": 0 } }
    guide.md
engine/modules/zones/
    module.json           { id: "zones", globals: ["zones"] }
    defaults.json         { "zones": { "draw": [], "hand": [], "discard": [], "exhaust": [] } }
    guide.md
engine/runtime/adapters/v1State.mjs  ToV2(stateV1), ToV1(stateV2)
engine/runtime/adapters/v1Paths.json v1 path → v2 path alias table
```

`v1Paths.json` (from the SPEC §1 list):

```json
{
    "hp": "components.combat.hp",
    "maxHp": "components.combat.maxHp",
    "block": "components.combat.block",
    "poise": "components.combat.poise",
    "poiseMax": "components.combat.poiseMax",
    "sp": "components.combat.sp",
    "mp": "components.combat.mp",
    "statuses": "components.statuses",
    "piles": "globals.zones"
}
```

### Steps

1. Read `engine/modules/stats/` first. If it already declares these fields, extend it instead of
   adding `combat-stats`, and note that in the PR. Then create the module folders above.
2. Write `ToV2` / `ToV1` by walking `v1Paths.json`. No hand-written field lists in code.
3. Round-trip test: for every `cases.json` under `engine/mechanics/**`, `ToV1(ToV2(state))` deep-equals the input.
4. Run every case on v2: convert the case's start state with `ToV2`, run, convert back with `ToV1`, compare.
5. Fix the evaluator path resolution until all cases pass. Do not edit `cases.json` files.

### Acceptance commands

```
node --test engine/runtime/adapters tests/mechanics-runtime.test.mjs
```
