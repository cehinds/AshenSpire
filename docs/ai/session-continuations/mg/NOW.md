# MG now

Session: 3 · Date: 2026-12-09 · Type: slice

## Done this session
- Slice: MG-F0.7.3 — `node tools/mg-done.mjs <slice>... --evidence "<text>"` marks slices done
- Commit: b71f10ed504 (+ 36f50b2bc6d, fbe9deba5ca) on feature/mg-f0-7-3-mark-done (PR into dev)
- Evidence: `node --test tests/mg-tools.test.mjs` 30/30; queue caught up for MG-F0.7.1 to .3
- Ratchet: mg-done ran the three shrink-only ratchet writes (see the PR for the drops)

## Next
- Slice: MG-F0.7.4 — `tools/mg/mgClean.js` + `tools/mg-clean.mjs` (story step 4)
- First step: tests with a temp git repo: an untracked, non-ignored file is never in the apply set
- Switch: none (F0.7 is tooling)
- `node tools/mg-next.mjs` now names it (F0.7 is a started story, so it ranks first)

## How to hand off now
- Rewrite this file first, then: `node tools/mg-done.mjs <slice> --evidence "<test/command/hash>"`
- mg-done refuses an unchanged or > 40-line NOW.md, then lowers the ratchets; commit what it changes
- Several slices at once: list every id; the session count moves on once

## Open
- Questions for owner: none
- Untracked files not mine: none
- Cleanup debt queued: clean worktrees merged into origin/dev, kept because they may be live sessions:
  ashenspire-pr-3395-452d9b, ashenspire-worktrees-f14951, focused-diffie-273e39,
  mg-prompts-review-2b3ba0, peaceful-aryabhata-ad9c56
- Rule for new files: tools/ and tests/ files may hold 0 literals; values go in `tools/mg/mgConfig.json`
- Comments: JSDoc on exported functions only, one short line per tag (owner, 2026-12-09)
