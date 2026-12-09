# MG-F12.3 Fold the framework

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Nothing imports `src/framework`; the folder is deleted.
- AC2 The 43 framework tests run against `engine/core` and pass.
- AC3 `tools/framework-gate.mjs` is retired, or points at `engine/core`.

Model: Sonnet. Sessions: 3–4. Switch: `framework.source` (`src` | `engineCore`).

### Steps

1. List every file and folder in `src/framework` (`git ls-files src/framework`; 19 files plus `data/`
   and `presentation/` today). Move the generic ones to `engine/core/framework/` with `git mv`. Leave re-export stubs at the old paths (one line each) for one release.
2. Move `tests/framework.test.mjs` imports to the new paths; every framework test must pass (count them before the move).
3. `src/framework/bridge.js` reads from `engine/core/framework` when `framework.source = engineCore`.
4. Card-game-specific pieces (`deck.js`, `weight.js`, `costs.js`) go to `engine/modules/cards/` or the game's
   modules, not `engine/core`. Check each with the separation guard.
5. Cleanup slice: delete the stubs and `bridge.js`; mark `docs/framework-cutover-report.md` closed.
