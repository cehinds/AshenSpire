# MG now

Session: 10 · Date: 2026-12-10 · Type: maintenance (covers MAINT-5, skipped while parallel sessions ran)

## Done this session
- Slice: MG-MAINT-10 — no feature work; feature slices may use `mg-done` again
- Legacy paths: none deleted; no `release` cut since the epic began (last 2026-11-20)
- Cleanup: 2 clean merged worktrees removed by hand (`mg-clean --apply` would take Codex's too)
- Full suite (`npm run test:all`): 42/6794 discovered red; 40 environmental (art packs unfetched,
  Linux bash path); fixed 2: stale build.summary.json, editor-config test read a CSV as JSON
- Ratchet: mg-done ran the shrink-only writes after merging `origin/dev` (see the PR)

## Next
- Slices: start-here order F0.4, F0.1, F0.3, F0.5, F0.2, F1.1; MG-MAINT-15 next maintenance

## Open
- Owner: export ≥10 saves (desktop, mobile, app); tests/fixtures/saves/real/README.md
- Debt: tool self-tests 45 (link check: 348 broken imports) and 52 (closed-set recall 6/7) red
- Rules: tools/, tests/ hold 0 literals (mgConfig.json); JSDoc on exports only; untracked not mine: none

## MG-F0.6 — complete (#3417, #3421, #3424)
- Shrink-only lists: style-rules.json exemptFiles (41), policy.json autoEnroll.exceptFiles (10)

## MG-F0.4 (parallel session)
- Done: F0.4.1 (#3425), F0.4.2 (#3434), F0.4.3 (#3428). F0.4.4 tool in #3430; saves needed

## MG-F0.2 (2026-12-10)
- ADR-001/002/003 accepted (main session, 2026-12-10); `src/framework` frozen, fixes only; fold at M5 (F12.3)

## MG-F0.1 (parallel session, 2026-12-10)
- F0.1.2-.5 done: guard scans `src/engine` + `src/model`; PR step; baseline 502 files
- F0.1.1 done (#3457): Studio reads content via `games/active.json` + `gameSource.js`; story done
- Next: move the other Studio folders onto the seam (kit, playDebug, backdrops, ...)

## MG-F0.3 (parallel session, 2026-12-10)
- Done (#3453): rules-purity lint gates npm test; 3 rule-path randoms seeded; parity unchanged

## MG-F0.5 (parallel session, 2026-12-10)
- Done: F0.5.1+F0.5.4 (#3454) switches schema, `LoadSwitches`, parity `--switch`/`--env-matrix`;
  F0.5.2+F0.5.3 (#3458) Studio `engineAdapter.js`, `implementations` block, Debug switch list

## MG-F13.1 (parallel session, 2026-12-10)
- F13.1.1 (#3456): content lives in `games/ashenspire/content/`; tools use `tools/lib/gamePaths.mjs`;
  the old folder resolves through `tools/lib/pathAliases.json` for one release. Next: F13.1.3, F13.1.2
