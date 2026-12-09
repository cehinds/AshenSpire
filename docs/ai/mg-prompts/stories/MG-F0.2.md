# MG-F0.2 Authority ADRs

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 An ADR, `docs/architecture/ADR-001-engine-authority.md`, picks `engine/runtime` or `src/framework` and gives the reasons.
- AC2 The ADR says what happens to the loser: fold it in, attic it, or delete it, with a date.
- AC3 `docs/framework-cutover-report.md` links to the ADR.

Model: **Opus** (judgment), short session. Sessions: 1. Switch: none.

### Goal

Three short decision records. Each is ≤ 1 page: context, options, decision, consequences, deadline.

### Files

```
docs/architecture/ADR-001-engine-authority.md
docs/architecture/ADR-002-ui-authority.md
docs/architecture/ADR-003-time-model.md
```

### Inputs

- `docs/framework-cutover-report.md`, `engine/runtime/SPEC.md`, `engine/mechanics/README.md`
- `BASELINE.md` (MG-F0.4) for the gate and test status
- `multi-game-engine-review.md` §4 rows 1, 9, 18

### Recommended decisions (owner confirms or overrides)

- ADR-001: `engine/runtime` is the rules authority. `src/framework` registries, compiler and validation
  fold into `engine/core` (MG-F12.3). Deadline: end of M1.
- ADR-002: the JSON screens become the UI authority, rendered by the DOM renderer. Hand-coded screens
  retire one by one (MG-F14.1). If the owner prefers code-first UI, the JSON screens are deleted instead.
- ADR-003: fixed-step `tick` in the core runtime; turn-based games use the `turns` module and never tick.

### Steps

1. Write each ADR using the template: **Status, Context (≤ 5 bullets with numbers), Options (2–3),
   Decision, Consequences, Deadline**.
2. Put "Status: proposed". Add a question in `NOW.md` asking the owner to accept or change each.
3. Link ADR-001 from the top of `docs/framework-cutover-report.md`.
