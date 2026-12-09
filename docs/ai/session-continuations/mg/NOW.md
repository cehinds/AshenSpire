# MG now

Session: 2 · Date: 2026-12-09 · Type: slice

## Done this session
- Slice: MG-F0.7.2 — `node tools/mg-next.mjs` picks the next slice and prints it in ≤ 60 lines
- Commit: 4b555989a32, 81bb8de772b on feature/mg-f0-7-2-pick-next (PR into dev)
- Evidence: `node --test tests/mg-tools.test.mjs` 16/16; reseed byte-identical
- Ratchet: none lowered; every mg file holds 0 literals (separation FAIL 52 → 52)

## Next
- Slice: MG-F0.7.3 — `tools/mg/mgDone.js` + `tools/mg-done.mjs` (story step 3)
- First step: tests for stale NOW.md, > 40 lines, unblocking dependents, `session` + 1
- Switch: none (F0.7 is tooling)
- Then run `node tools/mg-done.mjs MG-F0.7.1`, `MG-F0.7.2` and `MG-F0.7.3` so the queue catches up
- Until then `mg-next` shows MG-F0.4.1: F0.7 has no done slice yet, so it is not "started"

## Picking rules (built)
- Every 5th session: maintenance slice; else a `doing` slice; else ready slices ranked by
  started story, critical path, cleanup debt older than 5 sessions, smallest size, epic order
- Reseeding keeps slices no epic task makes (cleanup, maintenance) and their extra fields

## Open
- Questions for owner: none
- Untracked files not mine: none
- Cleanup debt queued: clean worktrees merged into origin/dev, kept because they may be live sessions:
  ashenspire-pr-3395-452d9b, ashenspire-worktrees-f14951, focused-diffie-273e39,
  mg-prompts-review-2b3ba0, peaceful-aryabhata-ad9c56
- Rule for new files: tools/ and tests/ files may hold 0 literals; values go in `tools/mg/mgConfig.json`
- Files list matches backticked paths in task text; a bare name like `mg-next.mjs` shows as (new)
