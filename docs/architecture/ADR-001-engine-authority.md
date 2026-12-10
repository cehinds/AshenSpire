# ADR-001: Engine authority

Status: accepted (main session, 2026-12-10) · Date: 2026-12-10 · Story: MG-F0.2

## Context

- Three code bases claim the rules: legacy `src/` (~233k JS lines), `src/framework` (2,874 lines)
  and `engine/runtime` (895 lines plus JSON ops and formulas). Work keeps landing in all three.
- `src/framework` cutover has stalled since 2026-09-01: its gate reads 7 PASS, 5 FAIL, 1 NOT_RUN
  (BASELINE.md), and 6 of its files import legacy `src/`.
- `engine/runtime` already has the epic's contract: pure `command`, `emit`, `query` returning
  `{ state, events }`, seeded randomness, no clock, no DOM.
- Test coverage is even: 84 runtime tests plus 281 mechanic case files, against 82 framework tests.
- Only 15 of 281 mechanics are portable, and the runtime's state and 49 ops are card-shaped.

Measurements: [engine-authority-comparison.md](engine-authority-comparison.md).

## Options

1. **`engine/runtime` is the authority.** Fold the framework's game-agnostic parts into
   `engine/core`; move its AshenSpire rules into game modules.
2. **`src/framework` is the authority.** Finish its cutover, then build command/emit/query on top.
3. **Keep both.** Rejected: two authorities is the drift this ADR exists to stop.

## Decision

Option 1. `engine/runtime` is the one rules authority. It is the only candidate with the
command/emit/query contract, it imports nothing from `src/`, and its gaps are already planned
(MG-F1.1 state v2, MG-F2.1 primitive ops, MG-F2.2 module ops).

## What happens to `src/framework` (the loser)

It is **folded in**, then deleted:

| Part | Goes to | When |
| --- | --- | --- |
| Registries, schema, property compiler, validation, known-bad corpus | `engine/core` | MG-F12.3 |
| Rule services: lifecycle, costs, deck, resources, weight, inheritance | `games/ashenspire` modules and mechanics | MG-F12.1, MG-F12.2 |
| Presentation (components, tooltip engine, confirmation grammar) | UI per [ADR-002](ADR-002-ui-authority.md) | MG-F14.1 |
| `bridge.js`, `importer.js`, `candidate.js`, `tools/framework-gate.mjs` | Deleted once no consumer reads them | MG-F12.3 |

## Consequences

- **Freeze from 2026-12-10:** no new rules or services land in `src/framework`; bug fixes only.
  New rules go to `engine/runtime` mechanics or a game module.
- The framework's 82 tests move with the code they cover; none are dropped.
- `docs/framework-cutover-report.md` stays the record of the old cutover until MG-F12.3 closes it.
- Legacy `src/engine` is strangled behind runtime commands, area by area, behind parity tests.

## Deadline

- Freeze: 2026-12-10 (now).
- Fold and delete: MG-M5 exit gate (story MG-F12.3), where the epic schedules it; M5 chosen over M1.
