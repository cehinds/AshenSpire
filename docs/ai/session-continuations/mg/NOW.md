# MG now

Session: 18 · Date: 2026-12-10 · Type: maintenance (MG-MAINT-18, after wave 4)

## Done this session
- Slice: MG-MAINT-18 — no feature work
- Studio workflow suite 14/14: the 5 reds were stale menus (Save deck in Content, Sandbox in Playtest, Run reloads a well Playtest, docked Weights link, `.art.face`)
- Review red cleared (#3507): PoseAnimator leaf, hitflash regex, checker-panel field set + registry layout, 2 tool rows, balance digest pin retired; `serve-watch` new-inode is a 1-in-12 flake
- Queue: slices take `blockedBy` (stories) and `hold` (reason); `note` is a non-epic slice's task text
- Cleanup: about 40 clean merged worktrees removed; legacy paths none (no `release` cut)

## Ratchets (shrink-only, owned in the queue)
- 17 `KNOWN_INVERSIONS` (tests/layering.test.mjs): 4 framework → F12.3.1; 13 → MG-F13.2.5
- 19 `overCap` files (tests/fixtures/layering-file-cap.json): 9 UI → F13.2.4 (waits on F14.1); `main.js` → F6.2; `save.js` → F13.3; 8 model/engine/content → MG-F13.2.6
- Command params: 0 open (MG-F8.2.4, #3515); tests require every registry's params closed

## Next (wave 5)
- Ready: cleanup F13.2.5, F13.2.6, MG-F4.1.ops, MG-F15.1.ci/.upgrader/.changelog/.studio
- Held: F12.3 until M5 (`hold`); F13.2.4 waits on MG-F14.1 (`blockedBy`)
- Next maintenance: MG-MAINT-20

## Open
- Follow-up: engine/host passes `confirmIds` via `ConfirmIdsFromArgs` (F7.1 + F7.4); flip `security.writeAllowlist` to enforce after a warn-clean run
- Debt: tool self-tests 45 (link check) and 52 (closed-set recall) red, as at MAINT-10
- Rules: tools/, tests/ hold 0 literals (mgConfig.json); JSDoc on exports only
- Module tests: `node --test <dir>` finds none on Node 24; use `"engine/modules/<id>/*.test.mjs"`
- README counts: `<!-- count:id -->` markers, `node tools/readme-counts.mjs` (gate in npm test); tag-model README counts still by hand

## Stories done (detail in each PR and the queue)
- F0.1-F0.7, F1.1-F1.3, F2.1, F2.2, F3.1, F4.1, F4.2 (#3514), F6.1, F7.1, F7.4, F8.1, F8.2 (#3515), F13.1, F14.2 (#3519), F15.1; F13.2 .1-.3 (+ #3489 model→engine gone)
- ADR-001/002/003 accepted; `src/framework` frozen, fold at M5 (F12.3); flip `splitOwners.keep` there
- Headless host: `npm run game -- run <game> <script.json>`; F5.1, F7.3, F8.3 and F12.1 can start
- Write guard: `tools/lib/writeGuard.mjs`; roots in game.json `studio.writableRoots` + appsettings `writeGuard`; `security.writeAllowlist` warn, enforce available
- Versioning: contract `$id`s carry `@major` (`node tools/contract-diff.mjs --check`); game.json pins `engine`
- `runtime.state` v1, `runtime.flow` main, `commands.contract` v2 available; switches in Debug menu
