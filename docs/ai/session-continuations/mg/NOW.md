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
- After that: the epic's start-here order F0.4, F0.1, F0.3, F0.5, F0.2, F1.1

## MG-F0.6 (parallel session, 2026-12-09)
- Story complete: CODE-STYLE.md rules (#3417); jsdocOnFunctions + moduleInterface checks (#3421);
  autoEnroll of new engine/, games/*/modules/, plugins/, tools/mg/ files (#3424)
- Shrink-only lists: style-rules.json exemptFiles (41), policy.json autoEnroll.exceptFiles (10)

## Session loop (tools built)
- Start: `node tools/mg-next.mjs`; clean: `node tools/mg-clean.mjs` (dry run), then `--apply`
- Hand off: rewrite this file, then `node tools/mg-done.mjs <slice>... --evidence "<text>"`
- mg-clean keeps worktrees touched in the last 24 h and never lists dev/review/test/release/main

## Open
- Questions for owner: export ≥10 saves (desktop, mobile, app); tests/fixtures/saves/real/README.md
- Untracked files not mine: none
- Cleanup debt: mg-clean lists one clean merged worktree, Codex's own
  (`.codex/worktrees/environment-art-prompt`); not applied, Codex manages it
- Rule for new files: tools/ and tests/ files may hold 0 literals; values go in `tools/mg/mgConfig.json`
- Comments: JSDoc on exported functions only, one short line per tag (owner, 2026-12-09)

## MG-F0.4 (parallel session)
- Done: F0.4.1 (#3425), F0.4.2 (#3434), F0.4.3 (#3428). F0.4.4 tool in #3430; saves needed

## MG-F0.2 (2026-12-10)
- ADR-001/002/003 + comparison in `docs/architecture/` (proposed); `src/framework` frozen, fixes only
- Owner: accept ADR-001, ADR-002, ADR-003? Fold the framework at M5 (F12.3), not M1?

## MG-F0.1 (parallel session, 2026-12-10)
- F0.1.2-.5: guard scans `src/engine` + `src/model` (`importRoots`), names the 5 class ids,
  runs as a PR step in `dev-preview.yml`, refuses `--allow-raise` under `CI`; real-tree test back on
- Baseline recorded once (502 files): the new scopes plus Studio files that gained hits while off
- F0.1.1: Studio reads game content through `games/active.json` + `gameSource.js`; sprites first
- Next: move the other Studio folders onto the seam (kit, playDebug, backdrops, inspector, ...)

## MG-F0.3 (parallel session, 2026-12-10)
- Done (#3453): rules-purity lint gates npm test; 3 rule-path randoms seeded; parity unchanged

## MG-F0.5 (parallel session, 2026-12-10)
- Done: F0.5.1+F0.5.4 (#3454) switches schema, `LoadSwitches`, parity `--switch`/`--env-matrix`;
  F0.5.2+F0.5.3 (#3458) Studio `engineAdapter.js`, `implementations` block, Debug switch list

## MG-F13.1 (parallel session, 2026-12-10)
- F13.1.1 (#3456): content lives in `games/ashenspire/content/`; tools use `tools/lib/gamePaths.mjs`;
  the old folder resolves through `tools/lib/pathAliases.json` for one release. Next: F13.1.3, F13.1.2
