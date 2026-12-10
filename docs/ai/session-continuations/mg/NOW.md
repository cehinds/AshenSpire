# MG now

Session: 10 · Date: 2026-12-10 · Type: maintenance (covers MAINT-5, skipped while parallel sessions ran)

## Done this session
- Slice: MG-MAINT-10 — no feature work; feature slices may use `mg-done` again
- Legacy paths: none deleted; no `release` cut since the epic began (last 2026-11-20)
- Cleanup: 2 clean merged worktrees removed by hand (`mg-clean --apply` would take Codex's too)
- Full suite (`npm run test:all`): 42/6794 discovered red; 40 environmental (art packs unfetched, Linux bash path); fixed 2: stale build.summary.json, editor-config test read a CSV as JSON
- Ratchet: mg-done ran the shrink-only writes after merging `origin/dev` (see the PR)

## Next
- Slices: F0.4 complete (#3468); F1.1 complete (#3465, #3469); F1.2 complete (#3472, 3 slices): v1 ops run on v2 via `adapters/v1Paths.json`, game stays v1; F2.1 complete (#3473: `engine/runtime/coreOps.json`, v2 only, `schedule`/`cancel` wait for F3.1); F2.2 complete (#3478, #3482: ops in their modules behind `runtime.ops.<module>`, dev on `module`, 6 ops as core-op steps on v2, legacy cap 32); F13.2 in progress: .1 done (#3480: 1,500-line cap, shrink-only `overCap`), `splitFrom` keeps one ratchet entry per split file (#3484), .2 done (#3485: combat.js split into `src/engine/combat/`), .3 done (#3488: actions.js split into `src/engine/actions/`), model->engine imports gone (#3489), .4 waits for MG-F14; F3.1 complete (#3479: `tick` behind `runtime.time`, timer queue, `engine/modules/turns`); F8.1 complete (#3481: `ashen.commands@2`, `engine/commands/bus.mjs`, Studio engine calls on the bus with `commands.contract` v2); MG-MAINT-15 next

## Open
- Debt: tool self-tests 45 (link check: 348 broken imports) and 52 (closed-set recall 6/7) red
- Rules: tools/, tests/ hold 0 literals (mgConfig.json); JSDoc on exports only; untracked not mine: none

## MG-F0.6 — complete (#3417, #3421, #3424)
- Shrink-only lists: style-rules.json exemptFiles (41), policy.json autoEnroll.exceptFiles (10)

## MG-F0.2 (2026-12-10)
- ADR-001/002/003 accepted (main session, 2026-12-10); `src/framework` frozen, fixes only; fold at M5 (F12.3)
## MG-F0.1 (parallel session, 2026-12-10)
- F0.1.2-.5 done: guard scans `src/engine` + `src/model`; PR step; baseline 502 files
- F0.1.1 done (#3457): Studio reads content via `games/active.json` + `gameSource.js`; story done
- Next: move the other Studio folders onto the seam (kit, playDebug, backdrops, ...)
## MG-F0.3 (parallel session, 2026-12-10)
- Done (#3453): rules-purity lint gates npm test; 3 rule-path randoms seeded; parity unchanged
## MG-F0.5 (parallel session, 2026-12-10)
- Done: F0.5.1+F0.5.4 (#3454) switches schema, `LoadSwitches`, parity `--switch`/`--env-matrix`; F0.5.2+F0.5.3 (#3458) Studio `engineAdapter.js`, `implementations` block, Debug switch list
## MG-F13.1 (parallel session, 2026-12-10)
- Done: content in `games/ashenspire/content/` (#3456), game modules in `games/ashenspire/modules/` (#3467), balance in `content/settings/<module>.json` (#3471); old paths alias for one release
## MG-F1.1 (parallel session, 2026-12-10)
- Done: F1.1.1+.4 (#3465) v2 schema, module `components`, `stateHash.js` (parity hashes via it); F1.1.2+.3 (#3469) `$entity.<ref>.<component>.<field>`, dev/test check, SPEC §1-3. `runtime.state` stays v1; MG-F1.2 maps v1 fields
## MG-F6.1 (parallel session, 2026-12-10)
- Done (#3477): `game.json` entry + 13 scenes, `engine/core/scenes` scene.go/push/pop, parity vs main.js; `runtime.flow` stays main until F6.2 boots from scenes

## MG-F4.1 (parallel session, 2026-12-10)
- Done (#3476): `engine/modules/grid` (grid global, cell component, 4 ops, 4 queries, 48 cases); its ops are not yet in a module `ops` file (F2.2 format), a follow-up
