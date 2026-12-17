# MG-F12.1 Port mechanics by usage

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 A portable-mechanics ratchet (15/281 today) only goes up; target ≥ 80%.
- AC2 Every ported mechanic has ≥ 3 cases plus a legacy-equivalence test using recorded combat replays.
- AC3 Port order follows measured usage in runsim (`tools/runsim.mjs`).

Model: Haiku per batch, after Sonnet ports the first batch as the example. Sessions: ~1 per 3–4 mechanics.
Switch: `runtime.mechanic.<id>` (`legacy` | `portable`).

### Goal

The portable-mechanic count only rises (15 of 281 today); target ≥ 80%.

### Steps (one batch = up to 10 mechanics, one PR)

1. Usage ranking (first time only): instrument `tools/runsim.mjs` with `--count-mechanics` and write
   `docs/architecture/mechanic-usage.json` (`{ id: firesPer100Runs }`). Port in that order.
2. For each mechanic `engine/mechanics/<id>/`:
   - Read `legacy.file` and `legacy.symbol` in its `mechanic.json`. Read that function only.
   - Rewrite the behavior as `service.json` steps using core ops + module ops.
   - Add cases until ≥ 3; include every branch in the legacy function.
   - Record 2 legacy combat replays that use this mechanic; replay them with the switch on `portable`; the hashes must match.
   - Set `"authored": true`, `"portability": "portable"`.
3. Update the ratchet baseline (`portable` count up).
4. Cleanup slice (after a release): delete the legacy function and its switch key.

### Example rewrite shape

```json
{
    "handlers": [
        {
            "on": "command.apply",
            "steps": [
                { "op": "add", "path": "$entity.target.components.statuses.poison", "amount": "$params.stacks" },
                { "op": "emit", "event": "statuses.applied", "payload": { "status": "poison", "target": "$params.target" } }
            ]
        }
    ]
}
```

### Traps

- Legacy code often reads hidden state (registries, balance). List every read before writing steps; each becomes
  a `$settings` or `$model` value.
