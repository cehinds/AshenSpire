# MG now

Session: 1 · Date: 2026-12-09 · Type: slice

## Done this session
- Slice: MG-F0.7.1 — `node tools/mg-next.mjs --seed` writes `docs/architecture/mg-queue.json` from the epic
- Commit: e1e6375d124, 2b6bc6681f7 on feature/mg-f0-7-1-queue-seed (PR into dev)
- Evidence: `node --test tests/mg-tools.test.mjs` 6/6; reseed byte-identical; ready 13, blocked 114
- Ratchet: none lowered; every file touched is new with 0 literals (separation FAIL 52 → 52)

## Next
- Slice: MG-F0.7.2 — `PickNextSlice` in `tools/mg/mgNext.js`; `mg-next.mjs` without `--seed` prints it
- First step: tests in `tests/mg-tools.test.mjs` for maintenance every 5th, doing wins, critical path first
- Switch: none (F0.7 is tooling)
- Queue note: MG-F0.7.1 still reads `ready` (mg-done is F0.7.3); skip it, mark it done once mg-done exists

## Open
- Questions for owner: none
- Untracked files not mine: none
- Cleanup debt queued: clean worktrees merged into origin/dev, kept because they may be live sessions:
  ashenspire-pr-3395-452d9b, ashenspire-worktrees-f14951, focused-diffie-273e39,
  mg-prompts-review-2b3ba0, peaceful-aryabhata-ad9c56
- Rule for new files: tools/ and tests/ files may hold 0 literals; values go in `tools/mg/mgConfig.json`
