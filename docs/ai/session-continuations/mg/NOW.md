# MG now

Session: 4 · Date: 2026-12-09 · Type: slice

## Done this session
- Slice: MG-F0.7.4 — `node tools/mg-clean.mjs` lists cleanup; `--apply` acts on scratch and worktrees only
- Also: MG-F0.7.5 marked done (MG-SESSION-PROMPT.md and the NOW.md template landed in #3403)
- Story MG-F0.7 is complete
- Commit: b2dbb76006c (+ fixes) on feature/mg-f0-7-4-clean (PR into dev)
- Evidence: `node --test tests/mg-tools.test.mjs` 42/42, incl. the never-delete-untracked test
- Ratchet: mg-done ran the shrink-only ratchet writes (see the PR)
- Parallel: MG-F1.3.1 — `node tools/mechanics-readme-counts.mjs` writes the README counts block;
  `--check` gates `npm test`. Story MG-F1.3 is complete (PR #3419)

## Next
- Slice: MG-MAINT-5 — session 5 is a maintenance session (no feature slice)
- First step: `node tools/mg-next.mjs`; then collapse cleanup debt, re-baseline, run the full suite
- Hand off with `node tools/mg-done.mjs MG-MAINT-5 --evidence "<...>"`
- After that: MG-F0.6.1 (merge the proposed `CODE-STYLE.md`), then the epic's start-here order
  F0.4, F0.1, F0.3, F0.5, F0.2, F1.1

## MG-F0.6 (parallel session, 2026-12-09)
- MG-F0.6.1 done: CODE-STYLE.md holds the epic's rules (#3417)
- MG-F0.6.2 done: style rules jsdocOnFunctions and moduleInterface (#3421);
  41 older files sit in its shrink-only exemptFiles
- Next: MG-F0.6.3 (auto-enrollment rule)

## Session loop (tools built)
- Start: `node tools/mg-next.mjs`; clean: `node tools/mg-clean.mjs` (dry run), then `--apply`
- Hand off: rewrite this file, then `node tools/mg-done.mjs <slice>... --evidence "<text>"`
- mg-clean keeps worktrees touched in the last 24 h and never lists dev/review/test/release/main

## Open
- Questions for owner: none
- Untracked files not mine: none
- Cleanup debt: mg-clean lists one clean merged worktree, Codex's own
  (`.codex/worktrees/environment-art-prompt`); not applied, Codex manages it
- Rule for new files: tools/ and tests/ files may hold 0 literals; values go in `tools/mg/mgConfig.json`
- Comments: JSDoc on exported functions only, one short line per tag (owner, 2026-12-09)

## MG-F0.4 baseline (parallel session, 2026-12-09)
- Done: MG-F0.4.1 — `docs/architecture/BASELINE.md` (PR #3425)
- Next: MG-F0.4.2 — fix or switch off (tests/registry.json, with reason) the 45 failing
  discovered files and 2 selftests listed in BASELINE.md; keep `npm test` green
